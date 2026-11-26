# Development roadmap

Each part ends with verification (typecheck, lint, build, manual test) and an update to PROJECT_STATUS.md.

> **Phase alignment.** Parts 2–4 delivered the interface, Gemini chat, and Supabase Auth/persistence. Part 5 adds private uploads and content-grounded multimodal analysis. Part 6 implements Google Search grounding and Deep Research (live citation verification is still pending Google quota availability). Part 7 adds six functional Gemini workspaces. Part 8 adds the voice and audio experience; its real Gemini Live API path is verified. Part 9 has the nonce CSP, shared database rate limits, and deployment documentation implemented; browser, hosted database, and production release gates remain. See `PROJECT_STATUS.md` for checks and exact limitations.

| Part | Scope | Done when |
| --- | --- | --- |
| **1. Foundation** | Architecture, config, env validation, Supabase clients and proxy, AI service skeleton, secure API pipeline, schema + RLS, docs | `npm run check`, `npm run build`, `/api/health` and `npm run check:gemini` pass locally |
| **2. UI platform** | Design system, app shell, chat surface, Projects, Library, Settings | Main routes and responsive interface are in place |
| **3. Gemini engine** | Server-side Gemini API, SSE streaming, model/error handling, local chat | Real responses stream without exposing the API key |
| **4. Supabase persistence** | Email/password Auth, profiles, protected pages, conversations, messages, projects, preferences, saved library, RLS | Signed-in data survives reload and is isolated by user |
| **5. Files and multimodal** | Supabase Storage uploads, Gemini Files API, supported document/media processing, previews and retention | A user attaches files and gets content-grounded answers |
| **6. Web search and Deep Research** | Gemini Google Search grounding, citations and source cards, multi-step research planning and gathering, structured reports, Library save and print-to-PDF | Chat and research reports show provider-grounded sources; live citation verification is recorded in `PROJECT_STATUS.md` |
| **7. Advanced AI workspaces** | Coding, data analysis, writing, learning, mathematics, creative tools; Gemini context; local code sandbox, charts, KaTeX, Library saving | Every workspace makes real Gemini requests and its local tools work; no arbitrary server-side code execution |
| **8. Voice and audio** | Browser dictation with editable transcription, AI response playback, dedicated voice studio, Gemini Live bidirectional audio with continuity and interruption handling | Real Live API audio input/output works; browser recording, permissions, and playback are manually verified on a supported device |
| **9. Hardening and launch** | Nonce CSP, shared Postgres rate limiting, dependency/security review, deployment configuration and documentation | Automated checks and build pass; hosted migration, browser/auth/isolation checks, search citations, operational monitoring, and production smoke tests are explicitly recorded before release |
