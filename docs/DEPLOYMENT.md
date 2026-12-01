# Deployment and release guide

This guide prepares a Vercel deployment backed by Supabase and Gemini. Run the checks listed here against the actual production project before calling the deployment ready. The repository's current known release gates are listed in [PROJECT_STATUS.md](../PROJECT_STATUS.md).

## 1. Prerequisites

- Vercel project connected to this repository.
- Supabase project with Auth, Postgres, and Storage enabled.
- Gemini API key with access to the model IDs configured for the app.
- Node.js 22 for local build checks (`package.json` accepts 20.9+).
- A production URL on HTTPS.

## 2. Supabase database and Auth

Apply migrations **in order**:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

The migration set is `0001_foundation.sql` through `0004_shared_rate_limits.sql`. Migration 0004 is a runtime dependency: authenticated API routes call `consume_api_rate_limit`. If the RPC or policy table is missing, the app returns 503 rather than silently disabling request limits.

If CLI access cannot apply SQL, use the Supabase Dashboard SQL Editor. Execute each migration file in order and confirm success before registering its version in the CLI migration history. The fallback and schema map are in [DATABASE.md](DATABASE.md). Never mark a migration applied when its SQL failed or was not run.

In Supabase Auth:

1. Enable email/password and configure SMTP/confirmation behavior for the intended sign-up flow.
2. Set Site URL to the production origin.
3. Add `https://<production-host>/auth/callback` to allowed redirect URLs. Add local and preview callback origins only if those environments are used.
4. Confirm the public `attachments` and `avatars` buckets are **private** and the expected policies are present. Do not make user files public.
5. Test with two non-admin accounts and verify each account cannot load, change, download, or delete the other account's records or files.

## 3. Environment variables

Add variables in Vercel **Project → Settings → Environment Variables**. Set them for the intended Production, Preview, and Development environments; redeploy after changes.

| Variable | Value / use |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Exact HTTPS origin used by this deployment, e.g. `https://assistant.example.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key; RLS is the authorization boundary |
| `GEMINI_API_KEY` | Google AI Studio / Gemini API key; server-only. Follow Google's current [key guidance](https://ai.google.dev/gemini-api/docs/api-key) for key type/restrictions. |
| `GEMINI_DEFAULT_MODEL` | Optional model override; otherwise app default |
| `GEMINI_FAST_MODEL` | Optional fast model override; otherwise app default |
| `GROQ_API_KEY` | Optional server-only text fallback key; tried after the primary model |
| `GROQ_CHAT_MODEL` | Optional Groq fallback model; defaults to `openai/gpt-oss-20b` |
| `OPENROUTER_API_KEY` | Optional server-only text fallback key |
| `OPENROUTER_CHAT_MODEL` | Optional OpenRouter fallback model; defaults to `openrouter/free` |
| `OPENCODE_API_KEY` | Optional server-only final text fallback key. OpenCode model use may be metered; configure only if you accept its account billing. |
| `OPENCODE_CHAT_MODEL` | Optional OpenCode fallback model; defaults to `kimi-k3` |
| `SUPABASE_SECRET_KEY` | Optional server-only key for account deletion and private object cleanup |
| `VERCEL_SUPPORT_LARGE_REQUEST_BODY` | Set to `1` only when the Vercel account/project supports the 20 MiB request-body beta and the function uses 4 GB memory; required for the app's current 20 MiB uploads |

Never set `UI_PREVIEW=1` in production. The app forces preview off in production, but keep environment intent clear. Never add AI provider or Supabase secret keys to `NEXT_PUBLIC_*`, source files, build args, or logs. The `/api/health` route reports configuration booleans only.

## 4. Vercel settings and uploads

`vercel.json` selects the Next.js framework and uses `npm ci` and `npm run build`. No custom rewrites, route functions, or static output mode are configured. Preserve the standard Next.js App Router deployment.

The app accepts files up to 20 MiB, while Vercel Functions have a smaller default request-body limit. Vercel announced a public beta supporting bodies up to 20 MiB when `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1` is enabled and the function uses 4 GB memory. Confirm this feature is available to the Vercel account and check the current [Function limits](https://vercel.com/docs/functions/limitations) and [20 MiB request body announcement](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib) before launch. Multipart overhead also counts toward the platform cap. If the beta is unavailable, do not advertise 20 MiB uploads on that deployment; reduce the app's upload limit or implement and verify a direct-to-private-Supabase upload flow.

## 5. Build and deploy

Before first traffic:

```bash
npm ci
npm run check
npm run build
npm audit
```

Push the reviewed branch and let Vercel build it. After deployment:

1. Request `/api/health`; verify configuration booleans only (do not treat it as a complete dependency health check).
2. Inspect response security headers including CSP, HSTS, `X-Content-Type-Options`, and `Referrer-Policy`.
3. Test email sign-up/sign-in, callback redirects, password recovery, sign-out, and a second account.
4. Send a streamed Gemini message; stop and regenerate a response.
5. Upload a small test document, analyze it, open it from Library, then delete it.
6. Verify web grounding only after a real search returns provider sources, and open the returned source links.
7. Exercise workspace save/download, research save/print, and voice on supported browser/device combinations.
8. Verify mobile navigation and layouts at phone and tablet widths, keyboard focus, and reduced motion.

Keep test data synthetic. Delete test users and uploaded files when finished.

## 6. Security and operational checks

- Keep Vercel build logs and browser bundles free of API keys. Search output should report findings without printing secret values.
- RLS must remain enabled on all user data tables. Migration 0004's limit policy/counter tables have RLS and no client table grants; only authenticated users can execute the function, which derives user identity from `auth.uid()`.
- Deploy the matching database migrations before deploying route code that depends on them.
- Use Supabase's publishable key only in the browser. Secret key access is isolated in server-only code.
- Review dependency alerts regularly. `npm audit` covers the lockfile but does not replace updates and runtime monitoring.
- Configure an error-monitoring service and alerting before a high-traffic launch. No external monitoring provider is configured by this repository today.
- Database-backed rate limits protect authenticated routes. The IP-based in-memory limiter exists only for local guest development and is not a production edge-wide limiter.

## 7. Troubleshooting

| Symptom | Check |
| --- | --- |
| Authenticated requests use degraded rate limiting | Apply migration 0004 to the same Supabase project and verify `consume_api_rate_limit` exists and can execute for `authenticated`; the process-local fallback is temporary and not shared across instances. |
| Login redirects to the wrong host or callback fails | Correct `NEXT_PUBLIC_APP_URL`, Supabase Site URL, and the `/auth/callback` allowlist entry; redeploy. |
| `GEMINI_MISSING` or AI unavailable | Set a valid server-side `GEMINI_API_KEY`; verify model access with `npm run check:gemini`. |
| Grounded Search returns 429 | Check Gemini API project quota and Search grounding access. Retry only when quota is available; do not treat an ungrounded answer as cited research. |
| Upload returns 413 on Vercel | Confirm the 20 MiB request-body beta is enabled and the function has 4 GB memory. Check total multipart body size. Otherwise lower the limit or use a verified direct upload implementation. |
| Upload succeeds but document analysis fails | Check private Storage permissions, file format/size validation, Gemini Files API availability, provider limits, and logs correlated by request ID. |
| CSP blocks a feature | Inspect browser console and the deployed `Content-Security-Policy`. Update the smallest required directive and add a regression check; do not broadly add `unsafe-inline` to scripts. |
| Microphone control is unavailable | Use HTTPS or localhost, grant the browser microphone permission, and test supported media-device/Web Audio/WebSocket APIs. SpeechRecognition availability varies; Live API has a separate connection status. |
| Production build fails after env changes | Confirm the lockfile install is clean and all required public/server envs are syntactically valid; `npm run build` is intended to work without credentials. |

## 8. Release limits to disclose

See [PROJECT_STATUS.md](../PROJECT_STATUS.md) for dated checks. Known open gates include live Google Search citation/source verification when provider quota is available, authenticated signup/recovery/logout and cross-user isolation checks, browser/device QA, migration 0004 on the hosted project, and production deployment smoke tests. A successful local build does not clear those gates.

## Privacy: fallback AI providers

Chats go to Google Gemini first. If Gemini is busy, slow or over quota and any of `GROQ_API_KEY`, `OPENROUTER_API_KEY` or `OPENCODE_API_KEY` is set, the plain-text conversation (never uploaded files) is sent to that provider instead. Those services have their own privacy terms, and free or "free-router" tiers may log prompts. Leave those keys empty if every message must stay with Google, and mention the fallback in your privacy policy if you enable it.

## Guest (signed-out) access

In production the AI routes require sign-in. `ALLOW_GUEST_AI=true` re-enables guests. Guest limits are per-process and keyed on request headers, so use guests only behind a platform that sets the client address itself (for example Vercel), put a bot challenge such as Cloudflare Turnstile in front, and move the limiter to a shared store before heavy use.
