# Project status

Last updated: 25 November 2026 · Current phase: **Part 9 — final QA, security and deployment (implementation complete; release gates remain open)**

Parts 1–8 are implemented. Part 6 connects chat search to Gemini Google Search grounding and adds a dedicated Deep Research workflow; its live source-verification gate remains open because Google returned HTTP 429 `RESOURCE_EXHAUSTED`, including the final rerun below. Part 9 adds a per-request nonce CSP, a shared atomic Postgres limiter, deployment configuration, and setup documentation. This report records the automated checks and the browser, account, quota, migration, and deployment checks that remain open. **The app is not being declared production-ready.**

## Part 9 — final QA, security and deployment

Implemented a production nonce CSP through Next.js `proxy.ts`, passed the nonce to the pre-paint theme script, and retained baseline security headers. Production CSP omits script `unsafe-inline` and `unsafe-eval`; the development policy adds `unsafe-eval` only for the Next.js dev runtime. The preview iframe for user-authored HTML/CSS/JS retains an opaque origin and a restrictive nested policy.

Replaced authenticated route limits with a shared, atomic Supabase Postgres function and fixed scope policies in migration 0004. The limiter derives ownership from `auth.uid()` and has no client table grants. If the function is missing, authenticated requests temporarily use a bounded per-user process-local limiter so existing accounts can load; apply migration 0004 promptly because serverless instances do not share fallback state. Other database/RPC failures still return 503. The IP-based guest limiter remains development-only. Added Vercel configuration and complete setup/deployment/troubleshooting documentation in README and `docs/DEPLOYMENT.md`. The final security review also removed raw insertion of Google Search suggestion HTML; the browser now parses it in an inert document and renders only bounded text with validated HTTPS links.

### Part 9 verification

| Check | Result |
| --- | --- |
| `npm run check` | **Pass** — TypeScript, ESLint, and 131/131 unit tests, including migration/RLS, CSP, and suggestion-link security assertions. |
| `npm run build` | **Pass** — optimized Next.js production build includes chat, auth, files, research, all workspace routes, and voice. |
| Production bundle inspection | **Measured** — signed-in home entry JS is 1.12 MB raw across 13 chunks; workspace detail route is 1.82 MB across 15. Moving Recharts into a lazy chart module reduced the workspace entry group by about 465 kB (20%) from the pre-change build. Monaco remains dynamically imported. These are raw build-manifest bytes, not browser Web Vitals or a runtime profile. |
| `npm audit` | **Pass** — zero vulnerabilities in the lockfile dependency tree. |
| `npm run check:gemini` | **Pass** — configured Gemini models were listed and a real `gemini-3.5-flash` call succeeded. |
| `npm run check:workspaces` | **Pass** — all six workspace modes returned real Gemini responses. |
| `npm run check:file-validation` | **Pass** — 3/3 format, signature, Office container, and unsafe ZIP tests. |
| `npm run check:file-analysis` | **Partial / quota blocked** — PDF and image fixtures returned grounded answers; the subsequent text, XLSX, DOCX, and ZIP requests received HTTP 429 free-tier daily quota exhaustion for `gemini-3.6-flash`. |
| `npm run check:live-voice` | **Pass** — real ephemeral-token handshake, 12 native PCM audio chunks, and response transcript. No physical microphone or local speaker was used. |
| `npm run check:web-search` | **Blocked** — Google Search grounding returned HTTP 429 `RESOURCE_EXHAUSTED`; there was no live citation/source URL to open. |
| Built production HTTP smoke | **Pass, limited** — `/` redirects signed-out users to `/login`, `/login` returns 200, `/api/health` returns only config booleans, and an unauthenticated `/api/chat` POST returns 401. CSP, HSTS, `nosniff`, and `Referrer-Policy` headers were present. This did not exercise an authenticated session. |
| Browser console and desktop/tablet/mobile visual review | **Not completed** — browser targeting was unavailable/reliable access could not be established in this run. No claim is made that the visual audit or console check passed. |
| Auth flows and cross-account isolation | **Not tested in this final pass** — sign-up, recovery, logout, two-user RLS checks and private file isolation need a live release test. |
| Hosted migration 0004 | **Not applied or live-verified** — prior hosted setup has migrations 0001–0003. Apply 0004 for shared cross-instance rate limits; the temporary process-local fallback preserves availability until then. |
| Vercel deploy and post-deploy smoke | **Not run** — environment configuration, platform upload settings, and release smoke checks remain deployment-owner tasks. |
| Client bundle secret scan | **Pass** — scanned 117 `.next/static` assets; configured Gemini and Supabase server secrets were not present. |

Vercel's 20 MiB function request-body option is currently a public beta, requires `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1` and 4 GB function memory, and must be confirmed for the target account. Without it, the app's 20 MiB upload feature exceeds the default platform request limit. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and Vercel's [function limit documentation](https://vercel.com/docs/functions/limitations).

### Open release gates

- Obtain Google Search grounding quota, run the real search check, and open/verify each returned provider citation destination. Do not mark citation behavior verified until this passes.
- Apply and verify Supabase migration 0004 against the exact hosted project before production use so request limits are shared across instances.
- Perform browser checks at desktop, tablet, and phone sizes; inspect console/CSP reports; complete keyboard/reduced-motion QA.
- Test registration, login, recovery, logout, account deletion policy, and two-user data/file isolation with test accounts.
- Test physical microphone permission, browser dictation, speech playback, and Live interruption/reconnect behavior on supported devices.
- Confirm whether Vercel's 20 MiB beta is available and validate actual maximum upload size; otherwise lower the advertised limit or ship a tested direct-to-private-Storage path.
- Run authenticated upload/Library and production route smoke checks after deployment. Configure external error monitoring/alerts; no monitoring service is included today.

Dependencies/credentials: live AI and research require a Gemini API key with model/grounding/Live access and available quota. Auth, persistence, rate limits and private files require Supabase plus migrations 0001–0004. Account deletion additionally uses `SUPABASE_SECRET_KEY`. Browser voice features depend on supported browser audio APIs and microphone permission. Production 20 MiB uploads depend on the Vercel beta/4 GB function configuration.

**Part 9 implementation is complete, but release verification is not. Do not call this application production-ready until the open gates above have passed.**

## Part 8 — voice assistant and audio experience

Added `/voice`, an original voice studio with two clearly labelled paths. **Dictation Chat** uses browser speech recognition to record and transcribe into editable text before sending it through the existing Gemini chat route. **Live Conversation** uses Gemini's native bidirectional Live API: an ephemeral, short-lived token is minted server-side, the browser streams PCM microphone audio over WebSocket, and native audio responses stream back with transcripts, interruption handling, session resumption, status, and reconnect/error controls. The permanent Gemini API key remains server-only. The same Live token endpoint supports short-lived session resumption handles; it does not label ordinary transcription plus speech playback as real-time conversation.

Assistant replies also have browser text-to-speech controls for play/pause/resume/stop, voice selection, rate, and optional autoplay. Voice preferences are stored locally. Dictation cancellation discards the current transcript; unsupported browser APIs and microphone denial/network failures have explicit messages. The voice studio is available from the sidebar, command palette, and Workspaces hub. Existing chat sending and streaming are preserved.

Browser support follows the browser's SpeechRecognition, SpeechSynthesis, Web Audio, media-device, and WebSocket APIs. Speech recognition is commonly available in Chromium browsers and Safari, but varies by browser/OS; Gemini Live requires a secure context (HTTPS or localhost), microphone access, and a network connection. Text-to-speech uses the voices installed in the current browser/OS. The UI reports unavailable APIs instead of simulating a successful recording.

### Part 8 verification

| Check | Result |
| --- | --- |
| `npm run check` | **Pass** — TypeScript, ESLint, and 127/127 unit tests, including PCM16 encoding and 16 kHz resampling. |
| `npm run build` | **Pass** — optimized Next.js production build includes `/voice` and `/api/live-token`. |
| `npm run check:live-voice` | **Pass** — real Gemini Live API ephemeral-token handshake, native PCM audio response, and output transcript. |
| `npm run check:live-voice -- <mono-16k-pcm.wav>` | **Pass** — real Gemini Live API received a synthetic speech recording and returned its input transcription plus native audio. The temporary fixture was removed. |
| Browser microphone permissions / physical microphone recording | **Not manually exercised** — no physical microphone was accessed during verification. Sign in if this app's Supabase auth is configured, then use `/voice` in a supported browser to grant access and test the actual device. |
| Browser speech playback controls | **Implemented; browser click-through not performed** — `SpeechSynthesis` playback depends on installed voices and browser autoplay rules. |

The synthetic audio API test exercises real provider-side audio input and output without capturing user speech. It does not substitute for confirming a particular computer's microphone, installed browser voices, or permission settings.

## Part 7 — advanced AI workspaces

Added a dedicated `/workspaces` home and six focused workspaces: Coding, Data Analysis, Writing, Learning, Mathematics, and Creative. They use the server-only Gemini client through a size-validated, rate-limited endpoint with authenticated production requests and the existing local guest path in development. Recent workspace turns are kept in a bounded, account-scoped browser history. Workspace responses are labelled as AI-generated; they do not present model-written URLs as citations. Deep Research remains the source-linked workflow for current claims.

Coding uses Monaco with multiple editable files, a browser-local project cache, AI generate/debug/explain/refactor/review actions, apply/copy/download controls, and Library saving. HTML/CSS/JavaScript preview runs only in an opaque-origin iframe with `sandbox="allow-scripts"`, a restrictive CSP, blocked network/form capabilities, and error reporting; arbitrary user code is never executed on the application server.

Data Analysis accepts bounded CSV and `.xlsx` uploads, parses them in the browser (the Excel parser uses a Web Worker), and provides a preview, missing-value counts, numeric summaries, trimming/deduplication/empty-row removal, Recharts visualizations, CSV download, Markdown report download, print-to-PDF, and Library saving. Gemini receives only the computed summary and first three rows across at most 20 columns when the user presses Ask Gemini; it is told that the sample may not represent the full dataset.

Writing offers essay/article/email/report drafting, summarization, rewriting, grammar correction, translation, outlining, and tone controls with editable output and copy/download/Library actions. Learning has level-adjusted tutoring, an answerable practice flow, JSON-schema-backed multiple-choice quizzes with answer feedback, and on-device progress. Mathematics combines Gemini explanations and KaTeX-rendered Markdown with a mathjs AST whitelist for local arithmetic, value tables, and graphs; assignments, property access, units, and arbitrary functions are rejected. Creative supports brainstorming, story premises, characters, outlines, scene writing, and refinement of editable output.

All workspaces are available from the sidebar, command palette, Explore shortcut, and `/workspaces`; saved responses and files appear in Library. README includes in-app walkthrough steps and the real-request check command.

### Part 7 verification

| Check | Result |
| --- | --- |
| `npm run check` | **Pass** — TypeScript, ESLint, and 125/125 unit tests, including CSV cleaning/statistics and safe math AST tests. |
| `npm run check:workspaces` | **Pass** — six sequential real Gemini calls (code, data, writing, learning quiz, math, creative), 6/6 non-empty, using `gemini-3.5-flash`; the quiz also matched the structured four-option response shape. |
| `npm run build` | **Pass** — optimized Next.js 16 production build includes `/workspaces`, `/workspaces/[workspace]`, and `/api/workspaces`. It used `NEXT_BUILD_DIST_DIR=.next-part7-build` so the already-running dev app kept its `.next` files. |
| Browser review | **Pass, limited scope** — the signed-in Chrome app rendered the Coding workspace, Monaco editor, file controls, Gemini result, sandboxed preview, and new sidebar navigation. I did not alter the existing workspace files during the visual review. |
| Manual workflow coverage | **Partial** — the other five workspaces received live Gemini service requests, but their full browser controls, especially an uploaded `.xlsx` file and quiz selection, were not clicked through in this pass. |

Run `npm run dev`, open `http://localhost:3000/workspaces`, and choose a workspace to exercise it. `npm run check:workspaces` makes real synthetic requests through the shared Gemini workspace service. See README for example prompts and preview/auth setup.

## Part 6 — web search and Deep Research

The composer search toggle is carried through the chat client and request validation to the server. When enabled, the server calls Gemini's Interactions API with Google Search grounding and provider-side interaction storage disabled. Responses are identified as AI-generated and grounded, while provider-returned sources are shown separately as title/domain cards with links, retrieval date, and Google Search suggestions. Citation links are generated only from provider-returned URL citation annotations; model-authored URLs are removed. Search source metadata is validated, deduplicated, stored with the message, and synchronized with signed-in conversations. Search suggestions are rendered from Google's supplied widget HTML without an iframe and are not persisted. Search errors or missing search citations surface as errors rather than fabricated answers or sources.

The `/research` workspace plans 2–4 queries, streams progress, gathers grounded information, and asks Gemini for a structured report with an executive summary, findings, conflicting claims, gaps/uncertainty, and conclusion. It presents grounded sources and citation links, records a distinct retrieval timestamp, and instructs the model to state publication dates only when those dates are explicitly present in the retrieved material. It supports saving the report to Library and printing to PDF. Research is unavailable in unauthenticated preview mode.

### Part 6 verification

| Check | Result |
| --- | --- |
| `npm run check` | **Pass** — TypeScript, ESLint, and 120/120 unit tests. |
| `npm run build` | **Pass** — optimized production build includes `/research` and `/api/research`. |
| `npm run check:gemini` | **Pass** — configured models listed and a real default-model generation request succeeded. |
| `npm run check:web-search` | **Blocked** — Earlier `generateContent` attempts with `gemini-3.5-flash` and `gemini-3.8-flash` returned HTTP 429 `RESOURCE_EXHAUSTED`; the Interactions API rerun also returned HTTP 429. No live result or citation was available to verify. |
| Source-link and citation verification | **Pending** — Google's quota prevented a live result, so no actual citations were available to open. The check script validates provider-returned citation links and URL/domain consistency without crawling source pages. |
| Visual review | **Pass** — reviewed the chat and research layouts in the local browser. An authenticated research run was not exercised. |

Implementation is complete, but live source verification remains an explicit release gate. Rerun `npm run check:web-search` after Google Search grounding quota is available, then open the returned citations to confirm the destination pages.

## Part 5 — advanced uploads and multimodal analysis

The chat composer now accepts multiple PDF, DOCX, XLSX, PPTX, TXT, CSV, JSON/JSONL, PNG, JPEG, WebP, audio/video, source-code and ZIP files. Drag/drop, paste, image previews, sequential upload progress, cancel/remove, retry, file-size limits, duplicate detection and per-file errors are integrated into the existing composer. A file must be stored successfully before it can be sent with a question.

Authenticated uploads are validated by extension, browser MIME and actual signatures/content before being saved to the private `attachments` Storage bucket and an owner-scoped metadata row. Uploads are limited to 20 MB each and 10 per chat send; SHA-256 avoids duplicate transfers. The Library lists files and supports private preview/download/deletion. Conversation deletion unlinks files but preserves them in the Library; explicit file or account deletion removes Storage objects. Gemini File API URIs are temporary cached references and are recreated from the durable Storage copy after expiry.

Text/CSV/JSON/source files are bounded UTF-8 text inputs. ZIP archives are inspected for safe paths and decompression limits; source and text entries are included while credentials, binaries and generated/dependency directories are skipped with a visible note. Gemini-native PDF, Office, image, audio and video inputs are sent as provider file parts. File IDs are resolved through the signed-in user's RLS scope before generation, and missing, oversized, expired or failed files produce explicit errors instead of an empty attachment acknowledgment. Guest development chat remains text-only.

Migrations 0001–0003 are documented in [docs/DATABASE.md](docs/DATABASE.md) and have been applied to the configured Supabase project. The project URL and publishable key are in the ignored `.env.local`; the private Gemini key remains server-only. The migrations were applied through the signed-in Dashboard SQL Editor because the supplied CLI access token was read-only. The CLI migration history was then registered and verified. No mock authentication was added.

### Part 5 verification

| Check | Result |
| --- | --- |
| `npm run check` | **Pass** — TypeScript, ESLint, and 113/113 unit tests. |
| `npm run check:gemini` | **Pass** — configured models available and a real default-model request succeeded. |
| `npm run check:file-validation` | **Pass** — valid PDF, PNG, TXT, XLSX, DOCX, ZIP, plus unsupported extension, MIME mismatch, malformed JSON/binary, Office structure, and unsafe ZIP path checks. |
| `npm run check:file-analysis` | **Pass** — synthetic PDF, image, text, spreadsheet, document, and ZIP fixtures returned answers containing their distinct contents. The text check passed on retry after a transient Gemini 503. |
| `npm run build` | **Pass** — optimized Next.js production build, including the authenticated file routes. |
| Live browser upload and Library | **Pass** — uploaded six synthetic files (PDF, PNG, TXT, XLSX, DOCX, ZIP); each showed Ready, appeared as private in Library, and was linked to the test conversation. |
| Live Gemini content grounding | **Pass** — Gemini returned the fixture-only values from all six files: `RAVEN-5842`, yellow, `CITRUS-2917`, `417`, `SILVER ORBIT 614`, and `JUNIPER-7631`. |
| Supabase schema and Storage settings | **Pass** — verified app tables, migration versions 0001–0003, RLS on the migration history table, private `attachments` and `avatars` buckets, 20 MB upload limit, and allowed MIME types. |
| Registration, password recovery, logout, and two-user isolation | **Not tested** — an existing signed-in account was used for this upload check; run those separate Auth and isolation checks before release. |

The browser workflow used generated fixtures and the configured server key; it exercised authenticated upload through Supabase Storage, file metadata, Library visibility, and Gemini answers grounded in the uploaded contents. Registration, recovery, logout, and cross-user isolation remain separate checks.

## Part 4 — Supabase, authentication and persistence

Implemented real Supabase email/password registration and login, email confirmation callbacks, password recovery, cookie-backed session refresh, protected routes, profile name/avatar management, logout, and account deletion. Account deletion is available only when `SUPABASE_SECRET_KEY` is configured server-side; the endpoint removes private Storage objects before deleting the Auth user.

Conversations and messages, project records and instructions, saved Library items, user preferences, pins, project assignments, and uploaded-file metadata now have user-owned Supabase rows. File metadata can reference a project, conversation, and message only when those records belong to the same user. `/api/data` verifies Auth claims, paginates account data, validates incoming changes, and relies on RLS. The browser cache is scoped by account. Existing local data is imported to the first account on that browser only when that account has no server data and the browser has not been bound to another user. Preview/sample records are never imported. The “Save chat history to this account” setting keeps new/edited chats in the browser when turned off.

Migration details and Supabase setup are documented in [docs/DATABASE.md](docs/DATABASE.md). A live authenticated account loaded and synchronized through the configured project after migrations 0001–0003 were applied. Registration, password recovery, logout, and two-user isolation were not part of this upload verification; no mock authentication was added.

### Part 4 verification

| Check | Result |
| --- | --- |
| `npm run check` | **Pass** — TypeScript, ESLint, and 107/107 unit tests. |
| `npm run build` | **Pass** — optimized Next.js production build with Supabase unconfigured. |
| `npm run check:gemini` | **Pass** — both configured models were listed and a real `gemini-3.5-flash` request succeeded. |
| Live database migrations and signed-in account sync | **Pass** — migrations 0001–0003 applied; current browser account loaded and synced through Supabase. |
| Registration, password recovery, logout, and two-user isolation | Not exercised in this phase; use a second test account for an isolation check before release. |

The persistence codecs and request schemas have focused tests for ownership-field rejection, bounded values, row restoration, RLS migration policies, project links, and interrupted streaming messages. These unit checks do not replace the live Auth and RLS checks listed above.

## What Part 2 delivered

An original, responsive interface for the platform. Everything below is implemented in code; see "Verification" for exactly what has and has not been run.

- **Brand and design system** — placeholder name **Orrera** (one file: `src/config/brand.ts`), an original animated mark (a ring and a satellite ring, interlaced, with a lens of light where they overlap), a jade + amber accent pair on warm "Paper" (light) and deep "Obsidian" (dark) surfaces, Geist + Instrument Serif + Geist Mono, 1.6px icon strokes, semantic tokens in `src/app/globals.css`, reusable primitives in `src/components/ui/`.
- **Home** — animated mark with glow, time-of-day greeting, large rounded composer (attach, model picker, web-search toggle, dictation, send/stop), six capability shortcuts, rotating suggestion cards, slow aurora + dot grid + grain background.
- **Chat** — home and conversations are one persistent surface: the composer glides from the middle of the page to the bottom when the first message is sent. Markdown with GitHub tables/task lists, themed code blocks with copy/save, streaming with stop and regenerate, scroll-to-latest, honest error states.
- **Shell** — collapsible sidebar (icon rail on desktop, swipe-to-close drawer below 1024px), New chat, command palette (search conversations and actions), grouped history with rename/pin/export/delete, Projects / Library / Explore / Settings, user menu, theme toggle with a circular-reveal transition, keyboard shortcuts.
- **Pages** — Projects (shared instructions that are really sent to the model), Library (saved responses and code), Explore (workspaces that set the chat's role), Settings, authentication and error pages. The original local-only/login behavior is superseded by Part 4 below.
- **Motion** — Motion (`motion/react`) for the composer glide, drawer, dialogs, menus, message entrance, hero stagger, mark spin-up and segmented highlight; CSS for ambient loops and flash-free sidebar/theme state. `MotionConfig reducedMotion="user"`, OS reduced-motion media query, and an in-app "Reduce motion" switch.
- **Data layer at the end of Part 2** — conversations, projects and saved items initially used a localStorage store. Part 4 now syncs authenticated account data through Supabase and keeps an account-scoped local cache.
- **UI preview mode** — development-only mode that renders the whole interface without Supabase or Gemini (see README). It cannot be active in a production build.

## Part 3 — Gemini AI engine and real chat

- **Server-side Gemini service** — uses the official `@google/genai` SDK behind `server-only`; `GEMINI_API_KEY` stays in `.env.local` and is never sent to client code. Defaults are `gemini-3.5-flash` and `gemini-3.5-flash-lite`; both were listed and exercised with the configured key.
- **Real SSE chat** — `/api/chat` forwards validated ordered history, selected model, and composed instructions to Gemini, then forwards actual provider chunks. The client requires a valid start and completion event, handles partial/malformed streams, errors, and cancellation. Existing stop and regenerate controls continue to use the local conversation store.
- **Development without Supabase** — local development can use the existing localStorage store and IP-limited guest chat route when UI preview is enabled. Production chat uses the Supabase-authenticated route added in Part 4.
- **Context and instructions** — request history is limited to 96,000 characters while saved conversations stay intact. Orrera defaults, workspace/project/custom context, and a server safety boundary are combined server-side.
- **Reliability and security** — message/model/history validation, model allowlist, 50-second provider timeout, client abort propagation, safe error mapping, and request rate limiting. Markdown still uses the existing safe renderer without raw HTML.

### Part 3 files

Added model/environment config, instruction composition, safe provider-error mapping, the SSE stream adapter, development guest-route utilities, and focused tests under `src/lib/ai/`, `src/lib/env/`, `src/lib/api/`, and `src/lib/validation/`. Updated the chat route, model configuration, local backend selection, streaming parser, context builder, `.env.example`, setup docs, and this status record. `.env.local` is ignored and contains the locally configured key; its value is not committed.

### Part 3 setup

1. Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY` there. Keep it server-only; do not use a `NEXT_PUBLIC_` name.
2. Run `npm run check:gemini` to confirm the key, configured models, and a real response.
3. Run `npm run dev`. Local chat works without Supabase and stores conversations in this browser. Production chat remains authenticated.

### Part 3 verification

| Check | Result |
| --- | --- |
| `npm run check` | **Pass** — TypeScript, ESLint, and 98/98 unit tests. |
| `npm run build` | **Pass** — actual Next.js production build. |
| `npm run check:gemini` | **Pass** — key accepted, both configured models listed, real default-model request succeeded. |
| Local `POST /api/chat` without Supabase auth | **Pass** — HTTP 200 SSE returned `start`, two genuine `text` events, and `done`; response text was `Orrera ready.` |
| Browser composer smoke | **Pass** — sent a synthetic prompt, saw the real reply and active model in the thread, then reloaded and saw it restored from localStorage. |
| `/api/health` | Gemini configured; Supabase not configured. This confirmed the local guest path rather than the authenticated path. |

**Still not verified in a browser:** mobile breakpoints, light theme, and stop/regenerate button clicks. Stop, regenerate, context, and localStorage behavior are covered by automated tests; the existing chat UI was otherwise left intact. A first test against `gemini-3.8-flash` received a temporary 503, so the default was changed to `gemini-3.5-flash`, which passed a real request.

## Honest capability notes

| Control | State today |
| --- | --- |
| Model picker, custom instructions, project instructions, workspaces | Real: sent to `/api/chat` as `model` / `systemInstruction`. |
| Streaming, stop, regenerate | Real, against `/api/chat`. Local development can use an IP-limited guest route with Gemini; production requires the existing Supabase sign-in route. |
| Attach files | Part 5 stores files in private Supabase Storage and sends validated file content to Gemini; a configured signed-in Supabase account is required. |
| Web search toggle | Real Gemini Google Search grounding with provider citations, source cards, retrieval date, and grounded-answer labeling. Live Search validation is pending quota availability. |
| Voice | Browser dictation, editable transcripts, response speech controls, and a genuine Gemini Live API workspace are implemented in Part 8; browser/device-specific microphone permission and playback still need a manual check. |
| Sample conversations | Hand-written, flagged "Sample", only seeded in preview mode, removable in Settings. Never presented as model output. |

## Part 2 verification record

Run in the build sandbox (no network, no browser, Node 24, TypeScript 6):

| Check | Result |
| --- | --- |
| `tsx --test "src/**/*.test.ts"` — 79 tests (store lifecycle, streaming, abort, regenerate, persistence, SSE parsing across chunk/UTF-8 boundaries, history building, grouping, search, attachments, error copy, routing, time, shortcuts, Markdown-to-plain) | **79 / 79 pass** |
| `tsc --strict --noUncheckedIndexedAccess --noUnusedLocals` on all of `src/` against hand-written declarations for the third-party packages | **0 errors in files written or edited in Part 2** (a planted-error test confirmed the checker was active) |
| Server-render smoke tests (11): shell + home, conversation, not-found, loading, thread states, Projects/Library/Explore/Settings with data, login variants, brand mark geometry, setup/404/error, theme script validity | **11 / 11 pass** (third-party modules stubbed; these tests are not part of the repo) |
| Static layout previews (WeasyPrint, not a browser) at 1440×900, 390×844 and 390×1500; dark and light; collapsed rail | Reviewed. Found and fixed: shortcut hints on non-Apple platforms, clipped suggestion rows on short viewports, space reserved under user messages, cramped Settings rows, raw Markdown in Library previews. |
| Lucide icon names | All 71 imported names exist in the Lucide set. |

**Not run (could not be, in this environment):** npm install, `npm run lint` (ESLint), `next build`, `next dev`, any real browser, real Supabase, real Gemini. The static previews cannot show shadows, blur, masks, gradient borders, animation or hover states, so those need a human look.

## Sign-off checklist for Part 2 (please run locally)

- [ ] `npm install`
- [ ] `npm run check` (typecheck + lint + tests). Expect possible small type or lint fixes on first install: the code was type-checked against stand-in declarations, not the real package types. Likeliest places: `react-markdown` component typing (`chat/markdown.tsx`), Motion props, Radix `asChild` + `forceMount` usage (`ui/modal.tsx`, `ui/menu.tsx`).
- [ ] `npm run build`
- [ ] `npm run dev`, open http://localhost:3000 (preview mode starts automatically without Supabase), then look at:
  - [ ] Home in dark and light; theme toggle (circular reveal, no flash on reload)
  - [ ] Type a message: the composer should glide to the bottom; the reply shows the "preview mode" notice
  - [ ] Open a sample conversation: Markdown table, code block copy/save, hover actions
  - [ ] Sidebar collapse (⌘/Ctrl+B), reload (stays collapsed, no flash), command palette (⌘/Ctrl+K)
  - [ ] Resize to ~390px and ~820px: drawer opens and swipes closed; on a real phone the composer stays above the keyboard
  - [ ] Settings → Appearance → Reduce motion; also the OS reduced-motion setting
  - [ ] Keyboard-only pass: skip link, focus rings, menus, dialogs
- [ ] With real keys (`.env.local`): sign in, send a message, stop and regenerate, reload and see history
- [ ] Capture desktop and mobile screenshots for the record

## Changes to Part 1 files

Additive or minimal:

- `package.json`: new dependencies and a `test` script.
- `src/app/layout.tsx` (fonts, theme script, metadata, viewport) and `src/app/globals.css` (design system): rewritten.
- `src/lib/supabase/proxy.ts`: page guard also protects `/`, `/library`, `/explore`; skips redirects only in UI preview; bounces signed-in users off `/login`. `src/proxy.ts` itself is unchanged.
- `src/lib/supabase/server.ts`: `AuthUser` gains optional `name` and `avatarUrl`.
- `src/lib/ai/chat-stream.ts`: the event type moved to `src/lib/chat/events.ts` (behaviour identical).
- `src/lib/utils.ts`: new helpers; the redirect fallback is now `/`.
- `src/components/ui/button.tsx`: new variants and sizes.
- New `src/app/auth/signout/route.ts`; old placeholder pages replaced.

## Known issues / risks

- Not yet installed or compiled against real package types (see checklist). Dependency ranges added in Part 2 are caret ranges: `react-markdown ^10`, `remark-gfm ^4`, `highlight.js ^11`, `@radix-ui/react-{dialog,dropdown-menu,tooltip}`, `tsx`. Pin after first install via the lockfile.
- Supabase migrations 0001–0003 and signed-in data sync were verified against the configured project. Registration, password recovery, logout, and two-user isolation still need separate live checks.
- The product name **Orrera is a placeholder**; run a trademark check before launch. Changing it is one line, and storage keys use `BRAND.storageNamespace` (`assistant`), so renaming does not reset users' data.
- Fonts load from Google Fonts at build time (`next/font`).
- The theme switch uses the View Transitions API where available and falls back to a colour fade elsewhere.
- Dictation needs a Chromium/Safari-class browser and microphone permission (`Permissions-Policy` already allows `microphone=(self)`).
- Google Search grounding suggestions are rendered with the grounded response. Live search/citation/source-link verification remains blocked by HTTP 429 quota; see Part 6 verification above.
- Resolved in Part 9: authenticated routes use the shared Postgres limiter and app routes use a request nonce CSP. Apply migration 0004 to the target Supabase project before deployment; browser CSP review is still an open release gate.
- Resolved from Part 1: "Theme follows system preference only; no manual toggle" (now Light / Dark / System).

## Technical decisions

See docs/ARCHITECTURE.md §11. New in Part 2: Orrera placeholder brand centralised in config; UI preview mode that is impossible in production; a client-side chat store with account persistence added in Part 4; `history.pushState` for the first-send URL change (no server round trip) with an optimistic active-conversation override; sidebar and theme state applied by an inline script + CSS so there is no flash; Radix primitives for accessibility with Motion for animation; `react-markdown` (no raw HTML) + `highlight.js` core with a small language set; capability flags (`src/config/capabilities.ts`) so controls never promise what the backend cannot do yet.
