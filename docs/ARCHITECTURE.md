# Architecture

Research date: 24 November 2026. Model IDs and library versions change often; re-check before each phase.

## 1. System overview

```mermaid
flowchart LR
  B[Browser<br/>React 19 client components] -->|HTTPS, cookies| P[proxy.ts<br/>session refresh + page guard]
  P --> RSC[Server Components<br/>layouts, pages]
  P --> API[Route Handlers<br/>/api/*]
  API --> G[authedRoute, or dev-only IP-limited guest route]
  G --> AI[AI service<br/>src/lib/ai]
  AI -->|API key, server only| GEM[(Gemini API)]
  G --> DB[(Supabase Postgres<br/>RLS per user)]
  RSC --> DB
  B -->|publishable key + user JWT| ST[(Supabase Storage<br/>private bucket)]
  B -->|publishable key + user JWT| AUTH[(Supabase Auth)]
```

Principle: the browser talks to Supabase only with the publishable key and the user's own JWT (RLS enforces isolation), and never talks to Gemini directly. All AI calls go through our Route Handlers.

## 2. Folder structure

```
src/
  app/                      Routes (App Router)
    (auth)/login/           Public auth pages
    (app)/                  Authenticated area (layout re-checks auth)
      chat/
    api/
      health/               Liveness + config booleans
      chat/                 Streaming chat endpoint (SSE)
      data/                 User-scoped snapshot and incremental sync
    auth/callback/          OAuth / email code exchange
    auth/update-password/   Recovery session password update
    layout.tsx, page.tsx, error.tsx, not-found.tsx, globals.css
  components/
    ui/                     shadcn/ui primitives (generated, owned by us)
    brand/                  Animated mark and logo
    shell/                  App shell: sidebar, drawer, top bar, command palette
    chat/                   Home, composer, messages, Markdown, code blocks
    pages/                  Projects, Library, Explore, Settings, Login screens
    <feature>/              Added per phase: files/, code/, analytics/
  lib/
    env/                    Zod-validated env: server.ts (server-only), public.ts
    supabase/               client.ts (browser), server.ts (per request), admin.ts (server-only), proxy.ts (session refresh)
    persistence/            Sync schemas, row codec, account-scoped client sync
    ai/                     client, models (allowlist), chat-stream (SSE), errors (mapping)
    api/                    route.ts (authedRoute pipeline), errors.ts, rate-limit.ts
    validation/             Zod schemas shared by client and server
    chat/                   Client domain logic: store, SSE client, history, search, prompts (framework-free, unit-tested)
    theme/, ui/             Theme switching, media/focus/clipboard/dictation hooks
    prefs.ts, preview.ts    Persisted preferences; UI preview switch (development only)
    logger.ts, utils.ts
  config/                   brand.ts (name placeholder), capabilities.ts (what the UI may promise)
  types/database.ts         Supabase types (regenerate with npm run db:types)
  proxy.ts                  Next.js 16 proxy (formerly middleware.ts)
supabase/migrations/        SQL migrations (schema, RLS, storage policies)
scripts/                    Developer tooling (check-gemini.mjs)
docs/                       Architecture and roadmap
```

Rule of thumb: `app/` composes, `components/` renders, `lib/` decides. Feature logic never lives in route files.

## 3. Frontend architecture

- Server Components by default; `"use client"` only for interactive leaves (composer, streaming message list, Monaco, charts).
- Heavy browser-only libraries (Monaco, Recharts) load via `next/dynamic` with `ssr: false` from client components, only on screens that use them.
- UI primitives from shadcn/ui on Tailwind v4 tokens (`globals.css`); Motion (`motion/react`) for state transitions, respecting `prefers-reduced-motion`.
- Client state: URL first, then a small framework-free external store read with `useSyncExternalStore` (`lib/chat/store.ts`, `lib/prefs.ts`). Signed-in changes sync incrementally through `/api/data`; localStorage is an account-scoped cache. Development preview without Supabase stays local.
- Shell: one persistent client shell (`components/shell/app-shell.tsx`) owns the sidebar, drawer, palette and shortcuts. Home (`/`) and conversations (`/chat/[id]`) are rendered by one `ChatSurface`, not by their pages, so the composer never remounts: it glides from the middle to the bottom (Motion layout) when the first message is sent, and the URL changes with `history.pushState` (no server round trip). An optimistic active-conversation override (`lib/chat/active.ts`) bridges router latency; the URL is the source of truth once navigation completes.
- No-flash state: theme, sidebar width and reduced-motion are applied before first paint by an inline script (`lib/theme/theme-script.tsx`) and then driven by CSS (`html.dark`, `html[data-sidebar]`, `html[data-motion]`), so there is no hydration mismatch or layout jump. Hooks read the same preferences through `useSyncExternalStore` with server-safe snapshots.
- Design system: semantic tokens in `globals.css` (oklch; Paper/Obsidian), custom Tailwind utilities via `@utility`, Radix for behaviour and accessibility, Motion for spring/layout/presence animation, CSS for ambient loops. Reduced motion is honoured three ways: `MotionConfig reducedMotion="user"`, the media query, and an in-app switch.
- UI preview mode (`lib/preview.ts`): development-only; renders the interface with a stand-in profile and sample data when Supabase is not configured (or `UI_PREVIEW=1`). Production builds ignore it.
- Honest capabilities (`config/capabilities.ts`): file analysis and web search use their server-side backends; web search uses Gemini Google Search grounding and provider-returned citations. Live grounding verification status is tracked in `PROJECT_STATUS.md`.
- Advanced AI workspaces (`/workspaces`): six dedicated client experiences call one authenticated/rate-limited `/api/workspaces` route backed by the shared server-only Gemini client. Bounded per-workspace conversation context is account-scoped in localStorage. CSV/Excel parsing, statistics and mathjs evaluation stay in the browser; only a compact data sample is sent when requested. Monaco preview uses an opaque-origin sandboxed iframe and never executes code on the server.
- Markdown math: `remark-math` + `rehype-katex` render math in the same safe Markdown pipeline (raw HTML remains disabled). The calculator validates mathjs AST node types and an explicit operator/function allowlist before evaluating locally.
- Streaming: the client reads `text/event-stream` from `/api/chat` with `fetch` and `ReadableStream`, cancelable via `AbortController`.

## 4. Backend API architecture

Authenticated Route Handlers use `authedRoute()` (`src/lib/api/route.ts`):

1. Generate a request id (returned as `x-request-id`).
2. Create a per-request Supabase server client and verify identity with `auth.getClaims()` (validates the JWT signature; `getSession()` is never trusted on the server).
3. Rate limit per user and route.
4. Enforce body size, parse JSON, validate with Zod.
5. Run the handler; convert any thrown error into a safe JSON error.

Server Actions, if used later, must apply the same checks.

When Supabase is not configured, `/api/chat` uses `publicRoute()` only in development. It applies body-size and Zod validation, rate-limits by proxy-provided client address, and returns the same request ID/error contract. Production remains behind the authenticated route. Preview conversations stay in the browser; signed-in data syncs through `/api/data` only after the server verifies the Auth user.

Error contract:

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "The request is invalid.", "requestId": "...", "details": [] } }
```

Streaming endpoints send errors that occur after headers as an SSE event `{ "type": "error", "code", "message" }`.

## 5. AI service architecture

- SDK: `@google/genai` (`GoogleGenAI`, `ai.models.generateContent` / `generateContentStream` for chat and file analysis, `ai.interactions.create` for Google Search grounding and Deep Research, `ai.files`, `ai.chats`, `ai.live`). The legacy `@google/generative-ai` package is not used.
- Single server-only client (`lib/ai/client.ts`).
- Model allowlist (`lib/ai/models.ts`) driven by env: `GEMINI_DEFAULT_MODEL` (default `gemini-3.5-flash`) and `GEMINI_FAST_MODEL` (default `gemini-3.5-flash-lite`). `npm run check:gemini` checks the configured key against Google's model list and makes a small real request with the default model. Clients can only choose IDs on the configured list.
- Stateless calls: the server receives a validated, recent conversation window from the account store on each turn. Older turns are trimmed from the request at a 96,000-character budget; the saved conversation itself stays intact.
- System instructions are composed on the server from Orrera defaults, workspace/project/custom context, and a final server safety boundary. Client context is encoded as data and cannot configure tools or provider credentials.
- Capabilities by phase: streaming chat, system instructions, structured output (JSON schema from Zod), function calling, Google Search grounding, file understanding via the Files API, image generation, Live API for voice. Each capability is a flag in the model registry.
- Model lifecycle: Google deprecates and reroutes model IDs on short notice (2.0, 3 Pro Preview and early 3.x IDs are shut down or rerouted; 2.5 Flash/Pro reroute from 1 Dec 2026). IDs therefore live in env, never in code paths.

## 6. Database architecture

Tables (see `supabase/migrations/0001_foundation.sql` and `0002_user_persistence.sql`):

| Table | Purpose |
| --- | --- |
| `profiles` | One row per auth user (created by trigger) |
| `conversations` | Chat threads with model and system instruction |
| `messages` | Gemini `Content` parts as `jsonb` + flattened text, token counts |
| `attachments` | Uploaded file metadata, storage path, Gemini Files API URI and expiry |
| `usage_events` | Token usage; writable only with the secret key |
| `projects` / `project_instructions` | User-owned folders and their separate instruction text |
| `user_preferences` | Theme, model, language, custom instructions and privacy/chat settings |
| `library_items` | Saved responses/code, unique by per-user item key |

User isolation: RLS on every exposed table, policies scoped to `(select auth.uid()) = user_id`; message inserts/updates and library items also require ownership of the related conversation. Conversation project links are checked against the same owner. The browser cannot submit a `user_id`; server sync derives it from verified Auth claims.

## 7. Authentication strategy

- Supabase Auth with cookie sessions via `@supabase/ssr` (`createBrowserClient`, `createServerClient`).
- `proxy.ts` refreshes the session on every request and redirects signed-out users from protected pages.
- Authenticated layouts and every API route re-verify with `getClaims()` (defense in depth).
- Providers: email/password and optional Google OAuth. Signup confirmation and recovery code exchange pass through `/auth/callback` with open-redirect protection (`safeRedirectPath`). Password recovery updates from `/auth/update-password`; sign-out is a same-origin POST to `/auth/signout`.
- Profile changes use authenticated APIs and private avatar Storage. Account deletion requires `SUPABASE_SECRET_KEY`, removes the user's private Storage objects server-side, then deletes the Auth user so database rows cascade.

## 8. File storage strategy

- Private Supabase Storage bucket `attachments`, path `<user_id>/<uuid>/<file_name>`; storage policies restrict each user to their folder. The bucket and API enforce a 20 MB per-file limit.
- The authenticated upload route validates file name, extension, browser MIME, byte signature, text encoding, JSON syntax, Office container contents, ZIP paths, size and SHA-256 before writing metadata. Per-user hashes avoid repeated storage. Browsers upload one file at a time with progress and cancellation.
- Supabase keeps the durable private copy. Library previews/downloads stream through an authenticated route. Files remain in the Library until explicit deletion or account deletion; deleting a conversation unlinks files but preserves them in the Library.
- Text, CSV, JSON, source files and ZIP source/text entries are read server-side from Storage and passed as bounded untrusted text. ZIP processing caps entry count and expansion, blocks traversal/encryption/symlinks, skips dependency/build folders and credential files, and names skipped entries in the model context.
- PDF, DOCX, XLSX, PPTX, image, audio and video files use Gemini's native Files API. The provider URI is only a cache; its expiry is saved and checked before use, then the file is re-uploaded from Supabase when stale. Provider failures are surfaced before a successful chat stream is returned.
- File analysis requires Supabase Auth because uploads and provider resolution use the user's RLS-scoped Storage and database client. Guest chat remains text-only.

## 9. Security model

| Risk | Control |
| --- | --- |
| API key leakage | Keys only in `server-only` modules; no `NEXT_PUBLIC_` prefix; `.env*` ignored |
| Cross-user data access | RLS on all tables and storage; server uses the user-scoped client, not the secret key |
| Abuse / cost | Atomic shared Postgres limit per authenticated user (migration 0004); local development guest requests use an in-process client-address limiter; body size caps, Zod length limits, model allowlist |
| Prompt injection via files/tools | Tool allowlists; tool results treated as data (Part 6) |
| XSS from Markdown or provider suggestions | Markdown does not enable raw HTML; suggestion markup is parsed inertly and reduced to text plus HTTPS links; strict nonce CSP |
| Open redirects | `safeRedirectPath` on auth callbacks |
| Script injection / clickjacking / sniffing | Per-request nonce CSP in `proxy.ts`; `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, HSTS in production |
| Error leakage | `AppError` messages only; provider errors logged server-side with request id |

Authenticated rate limits use the Postgres function and fixed policies installed by migration 0004. If the function is missing, the app falls back to a bounded process-local per-user limiter so accounts remain available while the migration is applied. This fallback is not shared across serverless instances; migration 0004 remains required for production-wide limits. The IP-based guest limiter is development-only.

The nonce CSP makes app routes request-rendered. It permits `unsafe-eval` only in development for the Next.js dev runtime; production scripts use the per-request nonce with `strict-dynamic`. The sandboxed code preview uses an opaque-origin iframe with its own restrictive CSP.

## 10. Environment configuration

`lib/env/server.ts` and `lib/env/public.ts` validate env with Zod. Parsing is lazy so builds succeed without secrets; failures report variable names, never values. Environments: local (`.env.local`), preview, production, configured in the hosting provider (Vercel recommended).

## 11. Technical decisions

| Decision | Reason |
| --- | --- |
| Next.js 16 `proxy.ts` instead of `middleware.ts` | `middleware` is deprecated in 16; proxy runs on Node.js |
| `getClaims()` for server auth | Verifies the JWT signature; `getSession()` is not trustworthy server-side |
| Supabase publishable/secret keys | Current Supabase key model, replacing anon/service_role naming |
| `motion` instead of `framer-motion` | Library renamed; import from `motion/react` |
| Recharts 3 with `react-is` override | Keeps `react-is` on the React 19 line |
| Model IDs in env | Gemini IDs are deprecated and rerouted frequently |
| SSE over WebSockets for chat | Works with Route Handlers and serverless; Live API voice uses WebSockets separately |
| Lazy env parsing | Build and health check work before secrets exist |
| Brand name in one config file | Name is a placeholder; UI, metadata and wordmark follow `BRAND.name` |
| UI preview mode (dev only) | Interface can be reviewed without secrets; impossible in production builds |
| `history.pushState` for the first-send URL | Instant home-to-chat transition, no server round trip or dev-compile delay |
| Inline theme script + CSS-driven sidebar/theme | No flash of wrong theme or sidebar width; no hydration mismatch |
| Radix primitives + Motion | Accessible dialogs/menus/tooltips with animated presence; CSS animations where cheaper |
| `react-markdown` + `highlight.js` core | Safe Markdown (no raw HTML) with a small language set instead of a heavy highlighter |
| localStorage account cache plus Supabase sync | Keeps the chat responsive while authenticated records remain durable and user-scoped |
| Browser-only data/math tools and a restricted code iframe | Keep uploaded tables and arbitrary code off the application server; require explicit user action before data summaries reach Gemini |
