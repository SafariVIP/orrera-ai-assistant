-- Foundation schema: per-user isolation enforced by Row Level Security.
-- Every table is owned by auth.users; users can only touch their own rows.

-- ---------- helpers ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- conversations ----------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text check (char_length(title) <= 200),
  model text,
  system_instruction text check (char_length(system_instruction) <= 8000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index conversations_user_updated_idx on public.conversations (user_id, updated_at desc);
create trigger conversations_updated_at before update on public.conversations
  for each row execute function public.set_updated_at();

-- ---------- messages ----------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'model', 'system', 'tool')),
  parts jsonb not null default '[]'::jsonb,   -- Gemini Content parts (text, file refs, tool calls)
  text_content text,                          -- flattened text for search/preview
  model text,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);

create index messages_conversation_created_idx on public.messages (conversation_id, created_at);
create index messages_user_idx on public.messages (user_id);

-- ---------- attachments ----------
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete cascade,
  message_id uuid references public.messages (id) on delete set null,
  storage_path text not null unique,          -- "<user_id>/<uuid>/<file_name>" in bucket "attachments"
  file_name text not null check (char_length(file_name) <= 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  gemini_file_uri text,                       -- Gemini Files API URI (expires; re-upload when stale)
  gemini_file_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index attachments_user_idx on public.attachments (user_id, created_at desc);

-- ---------- usage_events (written only by trusted server code with the secret key) ----------
create table public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now()
);

create index usage_events_user_created_idx on public.usage_events (user_id, created_at desc);

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.attachments enable row level security;
alter table public.usage_events enable row level security;

create policy "profiles: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "conversations: read own" on public.conversations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "conversations: insert own" on public.conversations
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "conversations: update own" on public.conversations
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "conversations: delete own" on public.conversations
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "messages: read own" on public.messages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "messages: insert into own conversation" on public.messages
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.user_id = (select auth.uid())
    )
  );
create policy "messages: delete own" on public.messages
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "attachments: read own" on public.attachments
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "attachments: insert own" on public.attachments
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
  );
create policy "attachments: delete own" on public.attachments
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "usage_events: read own" on public.usage_events
  for select to authenticated using ((select auth.uid()) = user_id);
-- No insert/update/delete policies: only the secret (service) key can write usage.

-- ---------- Storage: private bucket, one folder per user ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 52428800)
on conflict (id) do nothing;

create policy "attachments bucket: read own folder" on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "attachments bucket: upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "attachments bucket: delete own files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
