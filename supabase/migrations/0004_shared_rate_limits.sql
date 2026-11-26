-- Shared, atomic per-user limits for serverless deployments.
-- Clients can consume only their own bucket through the fixed scope policies.

create table public.api_rate_limit_policies (
  scope text primary key check (scope ~ '^[a-z][a-z0-9-]{0,39}$'),
  max_requests integer not null check (max_requests > 0 and max_requests <= 120),
  window_ms integer not null check (window_ms >= 1000 and window_ms <= 3600000)
);

insert into public.api_rate_limit_policies (scope, max_requests, window_ms) values
  ('account-delete', 2, 60000),
  ('avatar-delete', 8, 60000),
  ('avatar-upload', 8, 60000),
  ('chat', 20, 60000),
  ('data-read', 120, 60000),
  ('data-write', 120, 60000),
  ('file-check', 120, 60000),
  ('file-delete', 60, 60000),
  ('file-download', 120, 60000),
  ('file-list', 120, 60000),
  ('file-upload', 30, 60000),
  ('live-token', 5, 60000),
  ('profile-write', 20, 60000),
  ('research', 5, 60000),
  ('workspaces', 20, 60000);

create table public.api_rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null references public.api_rate_limit_policies (scope) on delete cascade,
  request_count integer not null check (request_count > 0),
  reset_at timestamptz not null,
  primary key (user_id, scope)
);

create index api_rate_limits_reset_at_idx on public.api_rate_limits (reset_at);

alter table public.api_rate_limit_policies enable row level security;
alter table public.api_rate_limits enable row level security;

revoke all on public.api_rate_limit_policies, public.api_rate_limits from public, anon, authenticated;

create or replace function public.consume_api_rate_limit(p_scope text)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer;
  v_window_ms integer;
  v_now timestamptz := now();
  v_count integer;
  v_reset_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'authenticated user required' using errcode = '42501';
  end if;

  select policy.max_requests, policy.window_ms
    into v_limit, v_window_ms
    from public.api_rate_limit_policies as policy
    where policy.scope = p_scope;
  if not found then
    raise exception 'unknown rate limit scope' using errcode = '22023';
  end if;

  insert into public.api_rate_limits as bucket (user_id, scope, request_count, reset_at)
    values (v_user_id, p_scope, 1, v_now + (v_window_ms * interval '1 millisecond'))
    on conflict (user_id, scope) do update
      set request_count = case
            when bucket.reset_at <= v_now then 1
            else least(bucket.request_count + 1, v_limit + 1)
          end,
          reset_at = case
            when bucket.reset_at <= v_now then v_now + (v_window_ms * interval '1 millisecond')
            else bucket.reset_at
          end
    returning bucket.request_count, bucket.reset_at into v_count, v_reset_at;

  -- Each active user's old route buckets are bounded and cleaned on their next request.
  delete from public.api_rate_limits as old_bucket
    where old_bucket.user_id = v_user_id
      and old_bucket.scope <> p_scope
      and old_bucket.reset_at <= v_now;

  return query select v_count <= v_limit, greatest(0, v_limit - v_count), v_reset_at;
end;
$$;

revoke all on function public.consume_api_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(text) to authenticated;
