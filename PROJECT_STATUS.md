# Project status

Last updated: 24 November 2026 · Current phase: **Part 1 — Foundation (code complete, awaiting local verification)**

## Completed

- Architecture defined and documented (docs/ARCHITECTURE.md), roadmap (docs/ROADMAP.md).
- Project configuration: Next.js 16, React 19, strict TypeScript, Tailwind v4, shadcn/ui config, ESLint 9 flat config, security headers.
- Environment: Zod-validated server and public env, lazy parsing, `.env.example`, git-ignored secrets.
- Supabase: browser client, per-request server client, `proxy.ts` session refresh and page guard, `getAuthUser()` via `getClaims()`, auth callback with open-redirect protection.
- AI service: server-only Gemini client, env-driven model allowlist, remote model listing, error mapping, SSE streaming helper.
- API: `authedRoute()` pipeline (auth, rate limit, size cap, Zod, safe errors), `/api/health`, `/api/chat` (streaming, no persistence).
- Database: migration with profiles, conversations, messages, attachments, usage_events, RLS policies, private storage bucket with per-user folder policies.
- Tooling: `npm run check:gemini` key and model verification script.
- Placeholder pages: home, login, chat (protected), error, not found.

## Remaining for Part 1 sign-off

- [ ] `npm install` on a machine with internet access (dependencies could not be installed in the build environment).
- [ ] `npm run check` and `npm run build` pass.
- [ ] `npm run dev` starts; `/api/health` returns `ok`.
- [ ] `npm run check:gemini` confirms both configured model IDs.
- [ ] Migration applied to a Supabase project; regenerate `src/types/database.ts`.

## Known issues / risks

- Not yet installed or compiled against real package types: written without network access. Syntax of every source file was checked; expect possible small type fixes on first install.
- Dependency ranges for 0.x packages (`@supabase/ssr`, `lucide-react`) are open ranges; pin after first install via the lockfile.
- Rate limiter is in-memory, per instance (replace before scaling; Part 9).
- No Content-Security-Policy yet (Part 9; depends on Monaco loading strategy).
- Login page is a placeholder; no sign-in method enabled yet (Part 2).
- Theme follows system preference only; no manual toggle yet.
- `messages` has no update policy by design (immutable); streaming replies are inserted once complete.
- Migration SQL has not been run against a database yet.

## Technical decisions

See docs/ARCHITECTURE.md §11. Summary: Next.js 16 `proxy.ts`; `getClaims()` for server auth; Supabase publishable/secret keys; `motion/react`; Recharts 3 with `react-is` override; Gemini model IDs in env (defaults `gemini-3.8-flash`, `gemini-3.5-flash-lite`); SSE for chat streaming; lazy env parsing.
