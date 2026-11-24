# Gemini Assistant

A full-featured AI assistant platform powered by Google Gemini, built on Next.js (App Router), Supabase and the Google Gen AI SDK.

> **Status:** Part 1 — foundation. See [PROJECT_STATUS.md](PROJECT_STATUS.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## Stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript (strict) |
| Styling / UI | Tailwind CSS v4, shadcn/ui (new-york), Lucide, Motion (`motion/react`, formerly Framer Motion) |
| AI | `@google/genai` (Google Gen AI SDK), server-side only |
| Data / Auth / Files | Supabase (Postgres + RLS, Auth via `@supabase/ssr`, Storage) |
| Validation | Zod 4 |
| Later phases | Monaco (`@monaco-editor/react`), Recharts 3 |

## Getting started

Requirements: Node.js 20.9+ (22 recommended, see `.nvmrc`), npm, and optionally the Supabase CLI + Docker for a local database.

```bash
npm install
cp .env.example .env.local      # then fill in values
npm run check:gemini            # verifies the key and the configured model IDs
npm run dev                     # http://localhost:3000
```

### Verify the foundation

```bash
npm run check                    # typecheck + lint
npm run build                    # production build (works without secrets)
curl http://localhost:3000/api/health
# {"status":"ok","checks":{"geminiConfigured":true,"supabaseConfigured":true},...}
```

The dev server runs even before Supabase or Gemini are configured: the health check reports what is missing.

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
| `typecheck` / `lint` / `check` | Static checks |
| `check:gemini` | Lists models available to your key and test-calls the default model |
| `db:types` | Regenerates Supabase types from the local database |

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — architecture, security model, decisions
- [docs/ROADMAP.md](docs/ROADMAP.md) — development phases
- [PROJECT_STATUS.md](PROJECT_STATUS.md) — completed, remaining, known issues, decisions
