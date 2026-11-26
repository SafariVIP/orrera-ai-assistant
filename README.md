# Orrery Gemini Assistant

A Next.js application for Gemini chat, private document analysis, grounded web research, six AI workspaces, and voice interaction. Authentication, persistence, uploads, and rate limits use Supabase.

> **Release status:** implementation and local automated QA are complete. This repository is not declared production-ready: live Google Search citations, full browser/device testing, account-isolation checks, the new Supabase rate-limit migration, and deployment smoke tests are release gates. See [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Capabilities

- Gemini chat with SSE streaming, saved conversations, edit/regenerate, Projects, Library, and account settings.
- Private PDF, Office, text, image, audio, video, code, and ZIP uploads with format/signature checks and Gemini content analysis.
- Google Search grounding and Deep Research with provider-returned citations and source cards. Search availability depends on the Google project’s grounding access and quota.
- Coding, Data Analysis, Writing, Learning, Mathematics, and Creative workspaces. Code preview runs in a sandboxed browser iframe; it is never executed on the app server.
- Browser dictation, editable transcripts, response speech controls, and a separate Gemini Live bidirectional audio flow.
- Supabase Auth, account-scoped persistence, private Storage, RLS, and atomic per-user rate limiting.

## Requirements

- Node.js 20.9 or newer (Node 22 recommended), npm, and Git.
- A Gemini API key for live AI features.
- A Supabase project for authenticated production features, persistence, private uploads, and database-backed rate limits.
- Supabase CLI and Docker only if you want to run Supabase locally.

## Install and run

```powershell
npm ci
Copy-Item .env.example .env.local
# Fill the values described below.
npm run dev
```

On macOS/Linux, replace `Copy-Item` with `cp .env.example .env.local`.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without Supabase, development starts in clearly labelled UI preview mode and stores work in this browser. Add `GEMINI_API_KEY` to get real local guest chat and workspace responses. Production never allows preview mode or unauthenticated guest chat.

`npm run check:gemini` checks the key, available models, and a real Gemini response. `npm run check:workspaces`, `npm run check:file-analysis`, and `npm run check:live-voice` also make real provider calls and may consume quota.

## Environment variables

Copy [.env.example](.env.example) to the ignored `.env.local` file. Do not commit local environment files.

| Variable | Required for | Browser-visible? |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Auth callbacks and production URL | Yes; use the exact origin, without a path |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Auth, database, and Storage | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser Supabase client; RLS still protects data | Yes |
| `GEMINI_API_KEY` | Gemini chat, workspaces, files, grounded search, and Live voice | **No** |
| `GEMINI_DEFAULT_MODEL` | Optional default model override | **No** |
| `GEMINI_FAST_MODEL` | Optional fast model override | **No** |
| `SUPABASE_SECRET_KEY` | Optional account deletion and server-side Storage cleanup | **No** |
| `UI_PREVIEW` | Optional local UI review override (`1` or `0`) | **No; development only** |

Never prefix Gemini or Supabase secret keys with `NEXT_PUBLIC_`. Server-only modules validate and consume private keys. Follow Google's current [Gemini API key guidance](https://ai.google.dev/gemini-api/docs/api-key) when creating/restricting a key. Do not place a Supabase personal access token or database password in the app environment.

## Supabase setup

1. Create a Supabase project and copy its Project URL and publishable key to the environment.
2. Enable email/password Auth. Set the Site URL and add `<APP_URL>/auth/callback` to the redirect URL allowlist. Configure email delivery/confirmation to match your sign-up policy.
3. Apply **all migrations 0001–0004** in order. The final migration installs the atomic, shared request limiter. If it is temporarily missing, authenticated requests use a process-local per-user fallback so the app remains usable; apply 0004 promptly because serverless instances do not share that fallback state.
4. Optionally set `SUPABASE_SECRET_KEY` for account deletion. Keep it server-only.

For local Supabase use `supabase start` and `supabase db reset`. For hosted projects, use `npx supabase link --project-ref <project-ref>` and `npx supabase db push`, or follow the Dashboard SQL Editor fallback in [docs/DATABASE.md](docs/DATABASE.md). Do not register migration history until the corresponding SQL has actually succeeded.

## Try the workspaces and voice

- Visit `/workspaces` and try each workspace. Data Analysis accepts CSV and XLSX; analysis sent to Gemini contains bounded computed summaries and a small sample, not the entire file.
- Visit `/research` for a multi-query research plan, progress, findings, citations, and a structured report. Saved reports appear in Library; print-to-PDF uses the browser print dialog.
- Visit `/voice`. Dictation is browser speech recognition followed by the normal chat request. **Live Conversation** is a separate real Gemini Live API session with streamed audio and interruption support; it requires a secure browser context and microphone permission.
- Visit `/settings` for account, appearance, privacy, and data controls.

Some browser APIs vary by browser and operating system. Microphone capture needs HTTPS or localhost. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for setup and troubleshooting.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run check                 # typecheck + lint + unit tests
npm run build
npm audit
```

Provider-backed checks (require valid credentials and available quota):

```bash
npm run check:gemini
npm run check:web-search
npm run check:workspaces
npm run check:file-validation
npm run check:file-analysis
npm run check:live-voice
```

`check:web-search` must return real provider citations before source-link verification can pass. The automated suite does not replace browser checks for responsive layouts, auth recovery/logout, two-user isolation, microphone permission, or playback. Current results and limitations are tracked in [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Deploy to Vercel

1. Import the repository into Vercel. The included [vercel.json](vercel.json) uses the Next.js framework and npm lockfile install/build commands.
2. Add the production environment values in the table above to the appropriate Vercel environments. Use the same Supabase project only where intended; configure Auth redirect URLs for each preview/production origin.
3. Apply Supabase migrations 0001–0004 and verify Auth, RLS, Storage, and the rate-limit RPC before routing user traffic.
4. Configure Vercel’s supported 20 MiB function request-body option and 4 GB function memory if retaining the current 20 MiB file upload limit; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Without that platform option, Vercel’s lower request-body cap rejects large uploads.
5. Run the production build and smoke checks, then test sign-in, chat, a small upload, Library, and account isolation with test accounts.

Use [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) as the complete deployment and troubleshooting guide. A passing build alone is not a production-readiness sign-off.

## Project layout

```text
src/app/                 Next.js pages, layouts, API routes, and auth callbacks
src/components/          Chat, shell, workspaces, research, voice, and UI
src/lib/ai/               Gemini SDK client and server-side AI operations
src/lib/api/              Authenticated/public route wrappers, validation, and limits
src/lib/files/            Upload validation, Storage and Gemini file handling
src/lib/persistence/      Supabase codecs, schemas, and sync
src/lib/security/         Content Security Policy generation
src/lib/web/              Grounded Search and Deep Research services
src/lib/workspaces/       Workspace prompts, data, and safe math helpers
supabase/migrations/      Ordered schema, RLS, Storage, and rate-limit migrations
docs/                     Architecture, database, and deployment documentation
```

## Documentation

- [Deployment and troubleshooting](docs/DEPLOYMENT.md)
- [Supabase schema, Auth, and RLS](docs/DATABASE.md)
- [Architecture and security model](docs/ARCHITECTURE.md)
- [Development roadmap](docs/ROADMAP.md)
- [Implementation status and test record](PROJECT_STATUS.md)
