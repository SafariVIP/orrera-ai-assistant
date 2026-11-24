# Project status

Last updated: 25 November 2026 · Current phase: **Part 3 — Gemini AI engine and real chat (implemented and verified)**

Part 1 (foundation) and Part 2 (UI platform) remain intact. The Part 2 visual sign-off checklist below is still useful, but the assigned Part 3 work has now been completed and verified in an environment with network access.

## What Part 2 delivered

An original, responsive interface for the platform. Everything below is implemented in code; see "Verification" for exactly what has and has not been run.

- **Brand and design system** — placeholder name **Orrery** (one file: `src/config/brand.ts`), an original animated mark (a ring and a satellite ring, interlaced, with a lens of light where they overlap), a jade + amber accent pair on warm "Paper" (light) and deep "Obsidian" (dark) surfaces, Geist + Instrument Serif + Geist Mono, 1.6px icon strokes, semantic tokens in `src/app/globals.css`, reusable primitives in `src/components/ui/`.
- **Home** — animated mark with glow, time-of-day greeting, large rounded composer (attach, model picker, web-search toggle, dictation, send/stop), six capability shortcuts, rotating suggestion cards, slow aurora + dot grid + grain background.
- **Chat** — home and conversations are one persistent surface: the composer glides from the middle of the page to the bottom when the first message is sent. Markdown with GitHub tables/task lists, themed code blocks with copy/save, streaming with stop and regenerate, scroll-to-latest, honest error states.
- **Shell** — collapsible sidebar (icon rail on desktop, swipe-to-close drawer below 1024px), New chat, command palette (search conversations and actions), grouped history with rename/pin/export/delete, Projects / Library / Explore / Settings, user menu, theme toggle with a circular-reveal transition, keyboard shortcuts.
- **Pages** — Projects (shared instructions that are really sent to the model), Library (saved responses and code), Explore (workspaces that set the chat's role), Settings (theme, reduce motion, default model, custom instructions, export/delete data, service status), Login (magic link + Google, wired to Supabase), 404 and error screens.
- **Motion** — Motion (`motion/react`) for the composer glide, drawer, dialogs, menus, message entrance, hero stagger, mark spin-up and segmented highlight; CSS for ambient loops and flash-free sidebar/theme state. `MotionConfig reducedMotion="user"`, OS reduced-motion media query, and an in-app "Reduce motion" switch.
- **Data layer** — conversations, projects and saved items live in `localStorage` behind `src/lib/chat/store.ts` (framework-free, unit-tested). Replacing it with Supabase later touches that file only.
- **UI preview mode** — development-only mode that renders the whole interface without Supabase or Gemini (see README). It cannot be active in a production build.

## Part 3 — Gemini AI engine and real chat

- **Server-side Gemini service** — uses the official `@google/genai` SDK behind `server-only`; `GEMINI_API_KEY` stays in `.env.local` and is never sent to client code. Defaults are `gemini-3.5-flash` and `gemini-3.5-flash-lite`; both were listed and exercised with the configured key.
- **Real SSE chat** — `/api/chat` forwards validated ordered history, selected model, and composed instructions to Gemini, then forwards actual provider chunks. The client requires a valid start and completion event, handles partial/malformed streams, errors, and cancellation. Existing stop and regenerate controls continue to use the local conversation store.
- **Development without Supabase** — with Supabase absent, `npm run dev` uses the existing localStorage store and an IP-limited guest chat route. Production continues to require the existing signed-in route; this phase adds no database persistence or auth provider.
- **Context and instructions** — request history is limited to 96,000 characters while saved conversations stay intact. Orrery defaults, workspace/project/custom context, and a server safety boundary are combined server-side.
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
| Local `POST /api/chat` without Supabase auth | **Pass** — HTTP 200 SSE returned `start`, two genuine `text` events, and `done`; response text was `Orrery ready.` |
| Browser composer smoke | **Pass** — sent a synthetic prompt, saw the real reply and active model in the thread, then reloaded and saw it restored from localStorage. |
| `/api/health` | Gemini configured; Supabase not configured. This confirmed the local guest path rather than the authenticated path. |

**Still not verified in a browser:** mobile breakpoints, light theme, and stop/regenerate button clicks. Stop, regenerate, context, and localStorage behavior are covered by automated tests; the existing chat UI was otherwise left intact. A first test against `gemini-3.8-flash` received a temporary 503, so the default was changed to `gemini-3.5-flash`, which passed a real request.

## Honest capability notes

| Control | State today |
| --- | --- |
| Model picker, custom instructions, project instructions, workspaces | Real: sent to `/api/chat` as `model` / `systemInstruction`. |
| Streaming, stop, regenerate | Real, against `/api/chat`. Local development can use an IP-limited guest route with Gemini; production requires the existing Supabase sign-in route. |
| Attach files | Picker, drag/drop, paste, previews, limits: real. **Files are not sent to the model** (future file phase); the composer says so. |
| Web search toggle | Toggles and persists. **Not connected** (Part 4: grounding with citations); the composer says so. |
| Voice | Dictation via the browser's speech recognition (Chrome/Edge/Safari). Live API voice is Part 8. |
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
- Conversations are per browser (localStorage), not synced and not encrypted; clearing site data deletes them. Server persistence is the next data-layer step (tables and RLS already exist).
- The product name **Orrery is a placeholder**; run a trademark check before launch. Changing it is one line, and storage keys use `BRAND.storageNamespace` (`assistant`), so renaming does not reset users' data.
- Fonts load from Google Fonts at build time (`next/font`).
- The theme switch uses the View Transitions API where available and falls back to a colour fade elsewhere.
- Dictation needs a Chromium/Safari-class browser and microphone permission (`Permissions-Policy` already allows `microphone=(self)`).
- Web search, when enabled in Part 4, must follow Google's grounding display requirements (Search Suggestions) before launch.
- Carried over from Part 1: in-memory rate limiter (Part 9); no CSP yet (Part 9; the inline theme script will need a nonce); migration not yet applied to a database; `messages` is insert-only by design.
- Resolved from Part 1: "Theme follows system preference only; no manual toggle" (now Light / Dark / System).

## Technical decisions

See docs/ARCHITECTURE.md §11. New in Part 2: Orrery placeholder brand centralised in config; UI preview mode that is impossible in production; local-first store behind one module; `history.pushState` for the first-send URL change (no server round trip) with an optimistic active-conversation override; sidebar and theme state applied by an inline script + CSS so there is no flash; Radix primitives for accessibility with Motion for animation; `react-markdown` (no raw HTML) + `highlight.js` core with a small language set; capability flags (`src/config/capabilities.ts`) so controls never promise what the backend cannot do yet.
