# Paperyth — Progress Log

Claude Code: update this file at the end of every milestone.

| Milestone | Status | Date |
|---|---|---|
| M0 Foundation | done | 2026-12-18 |
| M1 Discovery | done | 2026-12-18 |
| M2 Curate | done | 2026-12-18 |
| M3 Paper notes + pages | not started | |
| M4 Synthesis | not started | |
| M5 Ownership | not started | |
| M6 Audio | not started | |
| M7 Voice input | not started | |
| M8 Quiz | not started | |
| M9 Library + map | not started | |
| M10 Sharing + PDF | not started | |
| M11 Admin panel | not started | |
| M12 Payments (off by default) | not started | |
| M13 Polish | not started | |

## Log

### M0 — Foundation (2026-12-18)
- Next.js 16.5 (App Router, TS strict), Tailwind v4, shadcn/ui (Base UI flavour), Vitest, Playwright, Prettier.
- `supabase/migrations/0001_init.sql`: full schema, RLS on every table, indexes (hnsw, gin), RPCs
  (`consume_usage`, `get_public_synthesis`, `search_library`, `similar_paper_pairs`, `match_my_papers`,
  `set_paper_embeddings`), `audio` storage bucket + policies, seeds (Free plan, settings, free AI providers).
- Auth: Google, magic link, passkeys (behind `passkeys_enabled`), optional MFA (passkey or TOTP) in Settings → Security,
  invite-only gate, `ADMIN_BOOTSTRAP_EMAIL`, suspended users blocked.
- LLM router + Groq / Gemini / OpenRouter adapters, `llm_usage` logging, limits, fallback, JSON repair, tier filter.
- Entitlements (`can`, `limit`, `consume` via atomic RPC), settings cache, Gmail SMTP email adapter + `email_log`.
- App shell, sign-in, settings, `/api/health`, CI + keep-alive workflows.

Decisions:
- **`cacheComponents` is off** and the root layout is `force-dynamic`: every screen is per-user.
- **Recovery codes are our own** (`recovery_codes` table): Supabase's MFA recovery codes aren't available to projects yet.
- Paid-AI adapters are not written (CLAUDE.md: only when Francis asks). The router and admin already support them.
- On this machine `npm run build` (Turbopack) ran out of memory; `npm run build:webpack` passes. Vercel uses the normal build.

### M1 — Discovery (2026-12-18)
- `/api/research` (create; counts `syntheses_per_day` / `_per_month`), `/api/research/[id]` (state, tags, delete),
  `/plan` (LLM, or save the edited plan), `/search` (OpenAlex ×queries + CORE full text + snowball fetch),
  `/rank` (browser embeddings → scores → hybrid rule → era mix → cornerstones → P1…Pn with reasons).
- OpenAlex and CORE clients with retries, `per_page=100`, batched id/DOI lookups.
- Browser: embeddings worker (Transformers.js, all-MiniLM-L6-v2 q8), `PipelineEngine` + `usePipeline`
  (resume after reload, retries, pause/auto-resume on quota), plan chips with a 10 s auto-continue.
- If the on-device model can't load, ranking falls back to word overlap.

### M2 — Curate (2026-12-18)
- `/api/research/[id]/papers` (keep, remove, restore, keep_all, add, upload, confirm), `/search-more`.
- PDF uploads are parsed in the browser (pdf.js in a Web Worker); only the text is saved, owner-only.
- Curate board: Full text / Abstract only / Cornerstone / Uploaded badges, reasons, filters, search-more, upload.
