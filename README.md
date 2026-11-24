# Gemini Assistant

A full-featured AI assistant platform powered by Google Gemini, built on Next.js (App Router), Supabase and the Google Gen AI SDK.

> **Status:** Part 3 — server-side Gemini chat and streaming. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for verification and known limitations.

## Stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript (strict) |
| Styling / UI | Tailwind CSS v4, Radix UI primitives, shadcn-style components (`src/components/ui`), Lucide icons, Motion (`motion/react`, formerly Framer Motion) |
| Chat rendering | `react-markdown` + `remark-gfm` (no raw HTML), `highlight.js` core with a small language set |
| AI | `@google/genai` (Google Gen AI SDK), server-side only |
| Data / Auth / Files | Supabase (Postgres + RLS, Auth via `@supabase/ssr`, Storage) |
| Validation | Zod 4 |
| Later phases | Monaco (`@monaco-editor/react`), Recharts 3 |

## Getting started

Requirements: Node.js 20.9+ (22 recommended, see `.nvmrc`), npm, and optionally the Supabase CLI + Docker for a local database.

```bash
npm install
cp .env.example .env.local      # add GEMINI_API_KEY to this ignored local file
npm run check:gemini            # verifies the key and the configured model IDs
npm run dev                     # http://localhost:3000
```

`GEMINI_API_KEY` stays server-side. Do not rename it to a `NEXT_PUBLIC_*` variable or commit `.env.local`.

### Verify the foundation

```bash
npm run check                    # typecheck + lint
npm run build                    # production build (works without secrets)
curl http://localhost:3000/api/health
# {"status":"ok","checks":{"geminiConfigured":true,"supabaseConfigured":true},...}
```

The dev server runs even before Supabase or Gemini are configured: the health check reports what is missing. Supabase is not required for local Part 3 chat; configure `GEMINI_API_KEY` and conversations stay in this browser's localStorage.

### Review the interface without any backend

In development the interface runs without Supabase ("UI preview mode"). Start the dev server and open http://localhost:3000. It switches on automatically while Supabase is not configured and loads clearly labelled sample conversations. With `GEMINI_API_KEY`, local guest chat streams real replies and rate-limits requests by client address; without the key, replies stay off with an honest notice.

- `UI_PREVIEW=1` in `.env.local` forces it on; `UI_PREVIEW=0` forces it off.
- It can never be active in a production build, whatever the environment says (`src/lib/preview.ts`).
- Guest chat is development-only. Production chat uses the existing signed-in route.
- Sample data can be removed in Settings → Data.

### Database

Hosted project: create a project at supabase.com, then run `supabase link` and `supabase db push`, or paste `supabase/migrations/0001_foundation.sql` into the SQL editor.

Local: `supabase init` (once), `supabase start`, `supabase db reset`, then `npm run db:types` to regenerate `src/types/database.ts`.

## Environment variables

See [.env.example](.env.example). Rules:

- Only `NEXT_PUBLIC_*` values reach the browser. They must be safe to expose (Supabase URL and publishable key; access is enforced by RLS).
- `GEMINI_API_KEY` and `SUPABASE_SECRET_KEY` are read only in modules marked `server-only`. Importing them from client code fails the build.
- `.env*` files are git-ignored except `.env.example`.

## Scripts

| Script | Purpose |
| --- | --- |
| `dev` / `build` / `start` | Next.js |
| `typecheck` / `lint` | Static checks |
| `test` | Unit tests (`tsx --test`): conversation store, streaming, SSE parsing, search, grouping, attachments |
| `check` | `typecheck` + `lint` + `test` |
| `check:gemini` | Lists models available to your key and test-calls the default model |
| `db:types` | Regenerates Supabase types from the local database |

## Product name and branding

The name **Orrery** is a placeholder. Change `BRAND.name` (and, if you like, `tagline`) in `src/config/brand.ts` and the wordmark, titles, composer placeholder, metadata and login screen follow. The brand mark (`src/components/brand/brand-mark.tsx`) does not depend on the name; the favicon is `src/app/icon.svg`. Local storage keys use `BRAND.storageNamespace`, so renaming does not reset anyone's saved data.

## Interface overview

| Area | Where |
| --- | --- |
| Design tokens (light "Paper", dark "Obsidian", jade + amber accents) | `src/app/globals.css` |
| Primitives (button, modal, menu, tooltip, segmented, switch, toast, …) | `src/components/ui/` |
| App shell (sidebar, drawer, top bar, command palette) | `src/components/shell/` |
| Home, composer, messages, Markdown, code blocks | `src/components/chat/` |
| Projects, Library, Explore, Settings, Login | `src/components/pages/`, `src/app/(app)/`, `src/app/(auth)/` |
| Conversation store (localStorage today, Supabase later) | `src/lib/chat/store.ts` |
| What the UI may promise today (files, web search, dictation) | `src/config/capabilities.ts` |

Keyboard: `⌘/Ctrl+K` search, `⌘/Ctrl+Shift+O` new chat, `⌘/Ctrl+B` sidebar, `?` shortcut list.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — architecture, security model, decisions
- [docs/ROADMAP.md](docs/ROADMAP.md) — development phases
- [PROJECT_STATUS.md](PROJECT_STATUS.md) — completed, remaining, known issues, decisions
