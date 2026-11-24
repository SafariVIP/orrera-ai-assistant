# Development roadmap

Each part ends with verification (typecheck, lint, build, manual test) and an update to PROJECT_STATUS.md.

> **Re-scoping note.** Part 2 was executed as the **interface phase** (design system, shell, home, chat surface, Projects, Library, Explore, Settings, login screens). The table below is the original plan; read the Part 2 row as follows. Built (UI plus local persistence): sidebar and conversation list, streaming chat UI with Markdown and code rendering, stop/regenerate, model picker, sign-in screen wired to Supabase, custom instructions and project/workspace instructions sent as `systemInstruction`. **Still open from the original Part 2:** server-side persistence of conversations and messages (tables and RLS already exist) and verifying sign-in against a live Supabase project. Parts 3 onward are unchanged; their UI surfaces (attachment chips, web-search toggle, dictation) already exist and are gated by `src/config/capabilities.ts`.

> The active Part 3 brief supersedes the original Part 3 row below: Part 3 is the real server-side Gemini chat and SSE streaming phase. File understanding and other later capabilities remain future work.

| Part | Scope | Done when |
| --- | --- | --- |
| **1. Foundation** | Architecture, config, env validation, Supabase clients and proxy, AI service skeleton, secure API pipeline, schema + RLS, docs | `npm run check`, `npm run build`, `/api/health` and `npm run check:gemini` pass locally |
| **2. Auth + core chat** | Magic link + Google sign-in, app shell (sidebar, conversation list), streaming chat UI with Markdown/code rendering, stop/regenerate, persistence of conversations and messages, model picker | A user signs in, chats with streaming replies, reloads and sees history; another user cannot see it |
| **3. Files and multimodal** | Uploads to Storage, Gemini Files API, PDFs/images/audio, Office-to-text conversion, attachment chips, limits | A user attaches a PDF and gets answers grounded in it |
| **4. Tools and grounding** | Function calling framework, Google Search grounding with citations, structured outputs, tool allowlists | Answers show sources; tools run only from the allowlist |
| **5. Code workspace** | Monaco editor panel, code blocks to editor, diff view, copy/download | A user edits generated code side by side with the chat |
| **6. Analytics** | Usage metering (service-side writes), per-user dashboard with Recharts, quotas | Tokens per day and per model shown; quotas enforced |
| **7. Personalisation** | Custom instructions, saved prompts, projects/folders, search across conversations | A user organises chats into projects and finds old ones |
| **8. Voice and images** | Live API voice mode, image generation and editing | A user holds a voice conversation |
| **9. Hardening and launch** | Strict CSP, shared rate limiter, error monitoring, E2E tests (Playwright), accessibility pass, performance budgets, deployment pipeline | Production deploy with monitoring and passing E2E suite |
