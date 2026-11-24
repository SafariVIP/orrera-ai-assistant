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
    auth/callback/          OAuth / magic-link code exchange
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
    supabase/               client.ts (browser), server.ts (per request), proxy.ts (session refresh)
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
- Client state: URL first, then a small framework-free external store read with `useSyncExternalStore` (`lib/chat/store.ts`, `lib/prefs.ts`). The store is the only persistence boundary of the interface, so moving from localStorage to Supabase touches one module.
- Shell: one persistent client shell (`components/shell/app-shell.tsx`) owns the sidebar, drawer, palette and shortcuts. Home (`/`) and conversations (`/chat/[id]`) are rendered by one `ChatSurface`, not by their pages, so the composer never remounts: it glides from the middle to the bottom (Motion layout) when the first message is sent, and the URL changes with `history.pushState` (no server round trip). An optimistic active-conversation override (`lib/chat/active.ts`) bridges router latency; the URL is the source of truth once navigation completes.
- No-flash state: theme, sidebar width and reduced-motion are applied before first paint by an inline script (`lib/theme/theme-script.tsx`) and then driven by CSS (`html.dark`, `html[data-sidebar]`, `html[data-motion]`), so there is no hydration mismatch or layout jump. Hooks read the same preferences through `useSyncExternalStore` with server-safe snapshots.
- Design system: semantic tokens in `globals.css` (oklch; Paper/Obsidian), custom Tailwind utilities via `@utility`, Radix for behaviour and accessibility, Motion for spring/layout/presence animation, CSS for ambient loops. Reduced motion is honoured three ways: `MotionConfig reducedMotion="user"`, the media query, and an in-app switch.
- UI preview mode (`lib/preview.ts`): development-only; renders the interface with a stand-in profile and sample data when Supabase is not configured (or `UI_PREVIEW=1`). Production builds ignore it.
- Honest capabilities (`config/capabilities.ts`): controls whose backend does not exist yet (file reading, web search) work as UI and state so in the composer instead of pretending.
- Streaming: the client reads `text/event-stream` from `/api/chat` with `fetch` and `ReadableStream`, cancelable via `AbortController`.

## 4. Backend API architecture

Authenticated Route Handlers use `authedRoute()` (`src/lib/api/route.ts`):

1. Generate a request id (returned as `x-request-id`).
2. Create a per-request Supabase server client and verify identity with `auth.getClaims()` (validates the JWT signature; `getSession()` is never trusted on the server).
3. Rate limit per user and route.
4. Enforce body size, parse JSON, validate with Zod.
5. Run the handler; convert any thrown error into a safe JSON error.

Server Actions, if used later, must apply the same checks.

When Supabase is not configured, `/api/chat` uses `publicRoute()` only in development. It applies body-size and Zod validation, rate-limits by proxy-provided client address, and returns the same request ID/error contract. Production remains behind the authenticated route. Conversation data stays in the browser's localStorage.

Error contract:

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "The request is invalid.", "requestId": "...", "details": [] } }
```

Streaming endpoints send errors that occur after headers as an SSE event `{ "type": "error", "code", "message" }`.

## 5. AI service architecture

- SDK: `@google/genai` (`GoogleGenAI`, `ai.models.generateContent` / `generateContentStream`, `ai.files`, `ai.chats`, `ai.live`). The legacy `@google/generative-ai` package is not used.
- Single server-only client (`lib/ai/client.ts`).
- Model allowlist (`lib/ai/models.ts`) driven by env: `GEMINI_DEFAULT_MODEL` (default `gemini-3.5-flash`) and `GEMINI_FAST_MODEL` (default `gemini-3.5-flash-lite`). `npm run check:gemini` checks the configured key against Google's model list and makes a small real request with the default model. Clients can only choose IDs on the configured list.
- Stateless calls: the server receives a validated, recent conversation window from the localStorage client store on each turn. Older turns are trimmed from the request at a 96,000-character budget; the saved conversation itself stays intact.
- System instructions are composed on the server from Orrery defaults, workspace/project/custom context, and a final server safety boundary. Client context is encoded as data and cannot configure tools or provider credentials.
- Capabilities by phase: streaming chat, system instructions, structured output (JSON schema from Zod), function calling, Google Search grounding, file understanding via the Files API, image generation, Live API for voice. Each capability is a flag in the model registry.
- Model lifecycle: Google deprecates and reroutes model IDs on short notice (2.0, 3 Pro Preview and early 3.x IDs are shut down or rerouted; 2.5 Flash/Pro reroute from 1 Dec 2026). IDs therefore live in env, never in code paths.

## 6. Database architecture

Tables (see `supabase/migrations/0001_foundation.sql`):

| Table | Purpose |
| --- | --- |
| `profiles` | One row per auth user (created by trigger) |
| `conversations` | Chat threads with model and system instruction |
| `messages` | Gemini `Content` parts as `jsonb` + flattened text, token counts |
| `attachments` | Uploaded file metadata, storage path, Gemini Files API URI and expiry |
| `usage_events` | Token usage; writable only with the secret key |

User isolation: RLS on every table, policies on `(select auth.uid()) = user_id`; message inserts also require ownership of the conversation. `user_id` defaults to `auth.uid()`.

## 7. Authentication strategy

- Supabase Auth with cookie sessions via `@supabase/ssr` (`createBrowserClient`, `createServerClient`).
- `proxy.ts` refreshes the session on every request and redirects signed-out users from protected pages.
- Authenticated layouts and every API route re-verify with `getClaims()` (defense in depth).
- Providers: email magic link and Google OAuth. The login screen calls them with the browser client; the callback at `/auth/callback` has open-redirect protection (`safeRedirectPath`); sign-out is a same-origin POST to `/auth/signout`. Wired in Part 2, to be verified against a live Supabase project.

## 8. File storage strategy

- Private Supabase Storage bucket `attachments`, path `<user_id>/<uuid>/<file_name>`; storage policies restrict each user to their folder.
- Upload: the browser uploads directly to Storage with the user's JWT (no large bodies through our API), then calls an API route that validates type and size, records the row and forwards the file to the Gemini Files API.
- Gemini natively understands PDFs, images, audio and video, so few parsing libraries are needed. Office files (DOCX, XLSX, PPTX) are converted to text server-side (candidates: `mammoth`, `exceljs`), decided in Part 3.
- Gemini file URIs expire; `gemini_file_expires_at` triggers re-upload when stale.

## 9. Security model

| Risk | Control |
| --- | --- |
| API key leakage | Keys only in `server-only` modules; no `NEXT_PUBLIC_` prefix; `.env*` ignored |
| Cross-user data access | RLS on all tables and storage; server uses the user-scoped client, not the secret key |
| Abuse / cost | Per-user limit when authenticated; development guest requests are limited by client address; body size caps, Zod length limits, model allowlist |
| Prompt injection via files/tools | Tool allowlists; tool results treated as data (Part 4) |
| Open redirects | `safeRedirectPath` on auth callbacks |
| Clickjacking / sniffing | Security headers in `next.config.ts`; strict CSP in Part 9 |
| Error leakage | `AppError` messages only; provider errors logged server-side with request id |

Known limitation: the rate limiter is in-memory (per instance). Before multi-instance deployment, replace it with a shared store (a Postgres function in Supabase, or Redis) behind the same `RateLimiter` interface.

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
| localStorage conversation store behind one module | Usable UI now; swap for Supabase later without touching components |
