# CLAUDE.md — Paperyth

You are building **Paperyth**, a web app (installable PWA) that turns a research idea into a long, cited synthesis of real research papers from any field (it began with art research), with read-aloud audio, quizzes, a personal library and a knowledge map.

Owner: Francis Ogbuagu (developer, artist, tech founder in art). He builds milestone by milestone and reviews every step. Read this file fully at the start of every session.

## Read these before writing code

1. `docs/PRODUCT_SPEC.md` — what the product does, every agreed decision.
2. `docs/ARCHITECTURE.md` — stack, pipeline, data model, API routes, LLM router.
3. `docs/MILESTONES.md` — the build plan. Work on ONE milestone at a time.
4. `docs/PROMPTS.md` — the LLM prompt templates. Use them; don't invent new ones without saying so.
5. `docs/PROGRESS.md` — what is already done. Update it at the end of every milestone.

If any doc conflicts with this file, this file wins. If docs conflict with each other, stop and ask Francis.

## Non-negotiable rules

1. **Zero budget.** Only use free tiers and open-source libraries. Never add a paid service, a paid API, or a library that needs a paid key. If something seems to need money, stop and ask. (Exceptions: the Paystack adapter, which costs nothing until real payments happen, and paid-AI adapters, written only when Francis asks and shipped disabled.)
2. **One milestone at a time, in this order:** backend (routes, DB, logic) → tests → frontend, section by section. Don't start the next milestone until Francis says so.
3. **Plan first.** At the start of each milestone, present a short plan (files to create/change, migrations, tests) and wait for approval.
4. **Never invent citations.** The synthesis may only cite papers in the collection, using citation tokens. Every token is validated server-side before anything is shown or saved (see ARCHITECTURE.md → Citation validation). This rule has tests and they must always pass.
5. **Free-tier aware.** Every LLM call goes through `src/lib/llm/router.ts` (never call a provider SDK directly from a route). Cache everything: a paper's note is generated once and reused by every user and collection.
6. **Short server steps.** Each API route does one short step. The browser orchestrates the pipeline. No route should run long; long work is split into resumable steps stored in the `jobs` table.
7. **Heavy free work runs on the user's device:** embeddings (Transformers.js), text-to-speech (kokoro-js), PDF parsing (pdfjs-dist), PDF export (@react-pdf/renderer). Run model work in Web Workers. (Approved exception, 2026-12-28: open-access PDFs of papers are fetched and read on the server, once per paper, so notes come from full text; see ARCHITECTURE.md.)
8. **Security.** Row Level Security on every user-owned table. The Supabase service-role key is only used in server code, never shipped to the browser. Never commit `.env.local`. Validate every request body with zod.
9. **Private by default.** Every synthesis is private until the owner makes it public.
10. **Model IDs are never hard-coded** (free model lineups change often). Defaults come from env vars; admins can override them in the `ai_providers` table.
11. **Swappable by design.** Every external service sits behind an adapter interface: `LLMProvider`, `TTSEngine`, `STTEngine`, `PaperSource`, `PaymentGateway`, `EmailSender`. Adding a paid AI or a new payment gateway later means writing one adapter, adding its key and enabling it in the admin panel. No feature code changes.
12. **Check entitlements, never plan names.** Features and limits are checked with `can(user, feature)` and `limit(user, key)` from `src/lib/entitlements.ts`. Never write `if (plan === 'pro')`. Everyone starts on the `free` plan.
13. **Per-user limits always apply.** Users share the app's AI quota, so every AI-using route checks and increments the user's usage before calling the router.
14. **Payments are built but switched off.** The billing code ships complete and tested; the `payments_enabled` setting defaults to false. Gateway keys and secrets are server-only. Webhooks verify signatures before doing anything and are idempotent.
15. **Admin is a role protected by 2FA.** `/admin` requires `profiles.role = 'admin'` and a verified second factor: passkey (default) or authenticator app (aal2), or the optional email-code step-up (off by default). See ARCHITECTURE.md → Authentication. Every admin action is written to `audit_log`. The admin panel is branded like the rest of the app, not a default template.

## Stack (summary — details in ARCHITECTURE.md)

- Next.js (latest stable, App Router) + TypeScript (strict) + Tailwind CSS + shadcn/ui
- Supabase: Postgres + pgvector, Auth (Google + email magic link), Storage
- LLMs via router: Groq → Gemini → OpenRouter free models (fallback on 429/5xx)
- Papers: OpenAlex API (key required, free) + CORE API v3 (free key)
- In browser: Web Speech API (+ Groq Whisper fallback), kokoro-js, @huggingface/transformers, pdfjs-dist, @react-pdf/renderer, TipTap editor
- Tests: Vitest (unit + route tests), Playwright (UI flows)
- Hosting: Vercel Hobby (free, non-commercial)

## Commands

```
npm run dev          # local dev server at http://localhost:3000
npm run build        # production build (must pass before a milestone is done)
npm run lint
npm run typecheck    # tsc --noEmit
npm test             # Vitest
npm run test:e2e     # Playwright
```

If a command doesn't exist yet, create it in package.json during M0.

## Folder structure

```
src/
  app/                    # Next.js routes (pages + api/)
    api/                  # one folder per pipeline step
  components/             # UI (shadcn in components/ui)
  features/               # feature modules: research, synthesis, papers, audio, quiz, library, sharing, billing, admin
  lib/
    llm/                  # router.ts, providers/ (one adapter per provider), usage.ts
    tts/ stt/             # engine interfaces + adapters (kokoro-browser now, paid later)
    payments/             # gateway interface, paystack.ts, webhooks, subscriptions
    email/                # EmailSender interface, gmail-smtp.ts, templates/
    entitlements.ts       # can(), limit(), usage counters
    settings.ts           # app_settings + feature flags (cached)
    sources/              # openalex.ts, core.ts
    citations/            # tokens, validate.ts
    supabase/             # server.ts, client.ts, admin.ts
    validation/           # zod schemas
  workers/                # embeddings.worker.ts, tts.worker.ts, pdf.worker.ts
supabase/migrations/      # SQL migrations, numbered
tests/                    # vitest + fixtures (saved OpenAlex/CORE/LLM responses)
e2e/                      # playwright
docs/
```

## Conventions

- TypeScript strict, no `any` unless justified in a comment.
- Server code that touches the DB uses the Supabase server client with the user's session; admin client only for shared caches (papers, paper_notes) and jobs.
- External APIs (OpenAlex, CORE, LLMs) are mocked in tests using saved fixtures in `tests/fixtures/`. Tests never hit the real network.
- All LLM outputs that must be structured are requested as JSON and parsed with zod; on parse failure retry once with the error message, then fail the step cleanly.
- UI: reading surfaces use a serif face; metadata, IDs and stats use a monospace face. The feel is a scholar's research instrument — techy, precise, a little nerdy. Light and dark themes. Mobile and desktop are equally important.
- Every screen handles loading, empty, error and rate-limited ("free AI quota used up — resumes at HH:MM") states.
- Commit at the end of each milestone section with a clear message. Don't push unless Francis asks.

## End of every milestone

1. `npm run typecheck && npm run lint && npm test && npm run build` all pass.
2. Update `docs/PROGRESS.md`: what was built, decisions made, anything left over, how to test it manually.
3. Tell Francis exactly what to check in the browser.
