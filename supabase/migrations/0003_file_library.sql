-- Durable private file library. Uploaded bytes remain in Supabase Storage;
-- Gemini File API references are temporary caches and expire after 48 hours.

alter table public.attachments
  add column sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
-- A conversation can be deleted while the user still wants the upload in the Library.
alter table public.attachments drop constraint attachments_conversation_id_fkey;
alter table public.attachments add constraint attachments_conversation_id_fkey
  foreign key (conversation_id) references public.conversations (id) on delete set null;
create unique index attachments_user_sha256_idx
  on public.attachments (user_id, sha256)
  where sha256 is not null;

update storage.buckets
set file_size_limit = 20971520,
    allowed_mime_types = array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip',
      'application/json',
      'text/plain',
      'text/csv',
      'image/png', 'image/jpeg', 'image/webp',
      'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/mp4', 'audio/aac',
      'video/mp4', 'video/quicktime', 'video/webm', 'video/mpeg', 'video/x-msvideo', 'video/3gpp'
    ]
where id = 'attachments';

comment on column public.attachments.sha256 is 'Content hash for per-user duplicate avoidance; null for legacy attachments.';
comment on column public.attachments.gemini_file_uri is 'Temporary Gemini Files API URI. Re-upload from private Storage when expired.';
