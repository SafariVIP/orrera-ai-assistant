# Supabase database and account setup

## Apply migrations

Apply migrations in order so Auth profiles and private Storage buckets exist before the Part 4/5 tables and the shared limiter exists before authenticated APIs receive traffic:

```sh
npx supabase link --project-ref <project-ref>
npx supabase db push
```

For a local Supabase stack, run `supabase start`, then `supabase db reset`. Regenerate TypeScript database types with `npm run db:types` and review the generated diff before committing it.

If CLI access cannot apply SQL, use the signed-in Supabase Dashboard SQL Editor to run the four migration files one at a time, in numeric order, and confirm each succeeds. The SQL Editor does not populate the Supabase CLI migration history. Reconcile that history using the current Supabase CLI migration repair procedure before running `db push` again; do not fabricate migration-history rows or mark a migration applied before its SQL has succeeded. Never put a Supabase personal access token or database password in `.env.local` or client code; only the project URL and publishable key belong there.

- `supabase/migrations/0001_foundation.sql` creates profiles, conversations, messages, uploaded-file metadata, usage events, the private `attachments` bucket, and baseline RLS.
- `supabase/migrations/0002_user_persistence.sql` adds projects and project instructions, user preferences, saved library items, conversation pins/project links, message status, profile avatars, and a private `avatars` bucket. It also links uploaded-file metadata to projects and enforces same-owner project, conversation, and message relationships.
- `supabase/migrations/0003_file_library.sql` adds per-user SHA-256 deduplication, configures the private attachment bucket for the app's 20 MB limit and supported MIME types, and makes conversation deletion unlink uploads instead of deleting their Library rows.
- `supabase/migrations/0004_shared_rate_limits.sql` adds private per-user rate-limit buckets and fixed policies. Authenticated routes call `consume_api_rate_limit`; it derives the user from `auth.uid()` and atomically consumes the request budget. If the function is temporarily missing, a process-local per-user fallback preserves availability until the migration is applied; it does not provide cross-instance limits.

The application never accepts an owner ID from the browser. Each authenticated API request verifies Supabase Auth claims, obtains a user-scoped `@supabase/ssr` client, and relies on RLS for database and Storage access.

## Auth settings

Set these in `.env.local`:

```dotenv
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
SUPABASE_SECRET_KEY=<server-only-secret-key>
```

Only the URL and publishable key are public. `SUPABASE_SECRET_KEY` is used only by the server-side account deletion route to remove private Storage objects and delete the Auth user. If it is absent, all app features still work and the account deletion control explains that it needs configuration.

In Supabase Auth, enable email/password, configure confirmation email delivery as desired, and add the callback URL `http://localhost:3000/auth/callback` to the redirect allowlist. Add the production callback URL for deployments. Password recovery returns through that callback and then opens `/auth/update-password`. Google login remains optional and requires a configured Google provider.

## Persistence model

`profiles` stores a display name and an optional private avatar object path. `conversations` own message rows; project IDs and project instructions are stored separately. File metadata can optionally link to a project, conversation, and message, with database checks that those records belong to the same user. Deleting a conversation or project clears the link while keeping the file in the Library. SHA-256 is unique per user to avoid duplicate uploads. `gemini_file_uri` and its expiry are temporary provider cache fields; durable file bytes stay in private Supabase Storage. `user_preferences` stores the theme, default model, custom instructions, response language, web-search setting, and chat-history privacy preference. `library_items` stores saved responses/code with a per-user deduplication key.

The client loads a paged user snapshot from `/api/data` before rendering account data. Subsequent store changes are debounced and upserted incrementally; explicit deletions are sent as IDs. The browser cache is namespaced by authenticated user ID. A one-time migration imports pre-Part-4 browser data only when the account has no server data and the browser has not previously been bound to another account. Preview/sample records are never imported. During that import, chat attachment IDs are kept only when they match a file already present in the signed-in user's private file library; stale local references are reported and omitted so an old attachment cannot block account sync.

When “Save chat history to this account” is off, the client keeps new/edited chats in that account's local browser cache and stops sending them to Supabase. Existing cloud history remains until the user deletes it. Conversations, projects, preferences, and saved items are retained until the user deletes them or deletes the account; no automatic cleanup job is configured.

File objects remain until a user deletes them from Library or deletes the account; no automatic retention job is configured. Gemini File API references expire (normally within 48 hours) and are recreated from Storage on demand. Account deletion first removes the user's objects from the private `attachments` and `avatars` buckets using the server-only Supabase secret key, then deletes the Auth user. Database rows cascade from `auth.users`. Storage cleanup is required because deleting an Auth user does not cascade Storage objects.

## Verification

Unit tests cover the row codec, bounded sync schemas, owner-field rejection, and streaming-message restoration. A live signup/login/reset/logout and two-user RLS test requires a configured Supabase project or the local Supabase CLI stack; never replace these with mock authentication when doing a release check.
