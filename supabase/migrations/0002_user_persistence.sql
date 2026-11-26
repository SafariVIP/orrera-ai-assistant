-- User-owned application data. Every exposed table is protected by RLS.

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 280),
  color text not null default 'jade' check (color in ('jade', 'amber', 'sky', 'rose', 'violet', 'slate')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_updated_idx on public.projects (user_id, updated_at desc);
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

create table public.project_instructions (
  project_id uuid primary key references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  instructions text not null default '' check (char_length(instructions) <= 8000),
  updated_at timestamptz not null default now()
);
create index project_instructions_user_idx on public.project_instructions (user_id);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  default_model text not null default '' check (char_length(default_model) <= 120),
  custom_instructions text not null default '' check (char_length(custom_instructions) <= 3000),
  language text not null default 'en' check (char_length(language) between 2 and 35),
  web_search boolean not null default false,
  save_history boolean not null default true,
  privacy_preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(privacy_preferences) = 'object'),
  updated_at timestamptz not null default now()
);

create table public.library_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_key text not null check (char_length(item_key) between 1 and 240),
  kind text not null check (kind in ('response', 'code')),
  title text not null check (char_length(title) between 1 and 240),
  content text not null check (char_length(content) <= 200000),
  language text check (language is null or char_length(language) <= 80),
  conversation_id uuid references public.conversations (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, item_key)
);
create index library_items_user_created_idx on public.library_items (user_id, created_at desc);

alter table public.profiles add column avatar_path text;
alter table public.attachments
  add column project_id uuid references public.projects (id) on delete set null;
create index attachments_user_project_created_idx on public.attachments (user_id, project_id, created_at desc);
alter table public.conversations
  add column pinned boolean not null default false,
  add column workspace_id text check (workspace_id is null or char_length(workspace_id) <= 120),
  add column project_id uuid references public.projects (id) on delete set null;
create index conversations_user_project_updated_idx on public.conversations (user_id, project_id, updated_at desc);

create or replace function public.enforce_conversation_project_owner()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.project_id is not null and not exists (
    select 1 from public.projects p where p.id = new.project_id and p.user_id = new.user_id
  ) then
    raise exception 'Conversation project must belong to the same user.' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger conversations_project_owner before insert or update of project_id, user_id on public.conversations
  for each row execute function public.enforce_conversation_project_owner();

create or replace function public.enforce_attachment_owner_links()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.project_id is not null and not exists (
    select 1 from public.projects p where p.id = new.project_id and p.user_id = new.user_id
  ) then
    raise exception 'Attachment project must belong to the same user.' using errcode = '23503';
  end if;
  if new.conversation_id is not null and not exists (
    select 1 from public.conversations c where c.id = new.conversation_id and c.user_id = new.user_id
  ) then
    raise exception 'Attachment conversation must belong to the same user.' using errcode = '23503';
  end if;
  if new.message_id is not null and not exists (
    select 1 from public.messages m
    where m.id = new.message_id and m.user_id = new.user_id
      and (new.conversation_id is null or m.conversation_id = new.conversation_id)
  ) then
    raise exception 'Attachment message must belong to the same user and conversation.' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger attachments_owner_links before insert or update of project_id, conversation_id, message_id, user_id
  on public.attachments for each row execute function public.enforce_attachment_owner_links();
alter table public.messages
  add column status text not null default 'done' check (status in ('done', 'error', 'stopped', 'streaming')),
  add column error_json jsonb;
create policy "messages: update own" on public.messages
  for update to authenticated using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.user_id = (select auth.uid())
    )
  );
drop policy "attachments: insert own" on public.attachments;
create policy "attachments: insert own" on public.attachments
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
    and (project_id is null or exists (
      select 1 from public.projects p where p.id = attachments.project_id and p.user_id = (select auth.uid())
    ))
    and (conversation_id is null or exists (
      select 1 from public.conversations c where c.id = attachments.conversation_id and c.user_id = (select auth.uid())
    ))
  );
create policy "attachments: update own" on public.attachments
  for update to authenticated using ((select auth.uid()) = user_id) with check (
    (select auth.uid()) = user_id
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
    and (project_id is null or exists (
      select 1 from public.projects p where p.id = attachments.project_id and p.user_id = (select auth.uid())
    ))
    and (conversation_id is null or exists (
      select 1 from public.conversations c where c.id = attachments.conversation_id and c.user_id = (select auth.uid())
    ))
  );
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);

alter table public.projects enable row level security;
alter table public.project_instructions enable row level security;
alter table public.user_preferences enable row level security;
alter table public.library_items enable row level security;

create policy "projects: read own" on public.projects
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "projects: insert own" on public.projects
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "projects: update own" on public.projects
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "projects: delete own" on public.projects
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "project instructions: read own" on public.project_instructions
  for select to authenticated using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
create policy "project instructions: insert own" on public.project_instructions
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
create policy "project instructions: update own" on public.project_instructions
  for update to authenticated using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  ) with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
  );
create policy "project instructions: delete own" on public.project_instructions
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "preferences: read own" on public.user_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "preferences: insert own" on public.user_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "preferences: update own" on public.user_preferences
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "preferences: delete own" on public.user_preferences
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "library: read own" on public.library_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "library: insert own" on public.library_items
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and (conversation_id is null or exists (
      select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid())
    ))
  );
create policy "library: update own" on public.library_items
  for update to authenticated using ((select auth.uid()) = user_id) with check (
    (select auth.uid()) = user_id
    and (conversation_id is null or exists (
      select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid())
    ))
  );
create policy "library: delete own" on public.library_items
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.projects, public.project_instructions, public.user_preferences, public.library_items from anon;
grant select, insert, update, delete on public.projects, public.project_instructions, public.user_preferences, public.library_items to authenticated;
grant insert, update on public.profiles to authenticated;
grant update on public.attachments to authenticated;
grant update, delete on public.messages to authenticated;
grant update on public.conversations to authenticated;

drop policy "attachments bucket: upload to own folder" on storage.objects;
create policy "attachments bucket: upload to own folder" on storage.objects
  for insert to authenticated with check (bucket_id = 'attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Private avatar objects are scoped to a folder named for the owning auth user.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "avatars: read own" on storage.objects
  for select to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: insert own" on storage.objects
  for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: update own" on storage.objects
  for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: delete own" on storage.objects
  for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
