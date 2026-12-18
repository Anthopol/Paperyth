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

### M3 — Paper notes + paper pages (2026-12-18)
- `/api/research/[id]/notes` writes up to 2 notes per call; a paper's note is generated once and shared by all users
  (`paper_notes`, admin client). Uploaded documents get private `document_notes`.
- `/papers/[id]` (brief, links, "cited in" your research) and `/documents/[id]`.

### M4 — Synthesis (2026-12-18)
- `/outline` → `/section` (one per call, resumable) → `/finalize`. Each section only sees the notes for its aliases
  (min 3, max 8) and a short summary of the previous section.
- Citation validation (`src/lib/citations/validate.ts`): unknown aliases removed, malformed tokens repaired or dropped,
  a section is regenerated once when >20 % of its citations were invalid or it has uncited claims; the better attempt is kept.
  The report is stored in `syntheses.validation_report`.
- The doc is TipTap JSON with inline `citation` nodes (alias, paperId/documentId, label, abstractOnly). Tags come from the
  plan (no extra AI call). A "Timeline: how thinking changed" section is inserted before the conclusion.

### M5 — Ownership: edit, annotate, commentary (2026-12-18)
- `GET/PATCH /api/research/[id]/synthesis`, `POST …/synthesis/revert`, `GET/POST /api/syntheses/[sid]/annotations`,
  `PATCH/DELETE /api/annotations/[aid]`.
- Every saved doc goes through `sanitizeDoc`: citations whose alias isn't in the collection are removed and the attributes
  of valid ones are rewritten from the server (a pasted chip can't point at another paper); unknown nodes/marks dropped.
- Annotations anchor by text offsets + quote + 32 chars of context; after edits the quote is re-found (context wins).
  Anchors that moved are re-saved after each edit.
- UI: reader/editor (TipTap), citation picker (collection papers only), selection menu (Highlight / Note / Cite),
  margin sidebar on desktop, bottom sheet on phone, notes typed or spoken (optional audio clip kept in Storage),
  commentary with top/bottom placement, "Compare with AI original" (paragraph diff) + revert, references + "also consulted".

Decisions / notes:
- If every Vitest file fails with "failed to find the current suite", the shell is in a lowercase drive path
  (`c:\Users\...` or `/c/Users/...`): Vitest then loads itself twice. Run from `C:\Users\PC\paperyth` (capital C).

### M6 — Audio (2026-12-18)
- `POST /api/audio/script`: narrator mode is rule-based (no AI): headings become chapters, citations are spoken as
  "according to Adeyemi, writing in 2019" the first time in a paragraph, then "as Adeyemi notes"; the commentary is read
  where the owner placed it. Podcast mode (needs `podcast_mode` + `flag_podcast_mode`) writes **one chapter per call**
  and caches the lines in a draft `audio_assets` row keyed by a hash of the synthesis, so replays cost nothing.
- `GET/POST /api/audio` (list + reserve; checks `cloud_audio_mb` before the upload), `PATCH/DELETE /api/audio/[aid]`
  (position, delete incl. the Storage file). Files go to the private `audio` bucket at `{user}/{id}.mp3`.
- Browser: `tts.worker` (Kokoro-82M ONNX; WebGPU → WASM; MP3 via lamejs, mono 64 kbps), `kokoroBrowser` TTSEngine,
  `PlayerEngine` (generates 3 chunks ahead, ±15 s across chunks, chapters, pitch-preserving speed, resume position in
  localStorage), Read Aloud dialog (mode picked each time, voices, saved recordings + storage meter) and a mini-player bar.
  On synthesis pages and paper pages.

Decisions / notes:
- `next.config.ts` aliases `onnxruntime-node`/`sharp` out of browser bundles and `kokoro-js` out of server bundles
  (kokoro-js ships its own Transformers.js 3 with Node backends).
- The uploaded size is the client-declared size (the browser uploads straight to Storage under RLS). Good enough for a
  free-tier allowance; an admin can see real bucket usage in Supabase.
- If `next build` can't reach Google Fonts (offline), it retries and fails: build with internet.

### M7 — Voice input (2026-12-18)
- `POST /api/stt` (multipart `audio`, optional `language`): Groq Whisper behind the `STTEngine` adapter
  (`src/lib/stt/index.ts`), counts one `ai_requests_per_day`, maps provider 429 to "free AI quota used up".
- `useSpeechInput`: Web Speech API first, MediaRecorder + `/api/stt` otherwise. Mic on the research idea, on notes
  (text + optional audio clip kept in Storage) and on the commentary; quiz answers use it in M8.

Decisions:
- Upload limit is **4 MB**, not Whisper's 25 MB: Vercel Hobby rejects request bodies over 4.5 MB (≈15 min of Opus audio).
- STT usage is logged in `llm_usage` with provider `groq-whisper`, so it doesn't eat into the LLM router's Groq counters.

### M8 — Quiz (2026-12-18)
- `GET/POST /api/research/[id]/quiz`: a bank of ~24 questions written in at most **two** short AI calls (sections split
  in half when the synthesis is long); the first call counts one `quiz_generations_per_day`, the browser calls again with
  `quizId` to finish. Asking again returns the existing bank with no AI. `fresh: true` writes a new bank.
- Questions are cleaned server-side: citation tokens become names, invented aliases are dropped, MCQs must have 4
  distinct options including the answer, duplicates removed, section index clamped, ids `q1…qN`.
- `POST /api/quiz/[qid]/grade`: MCQ checked on the server, flashcards self-rated (again/hard/good/easy), short and spoken
  answers marked by the AI (`grade`). Every answer is stored in `quiz_attempts`; misses enter `review_items` (SM-2) and
  items already in review are rescheduled. `GET /api/review`: due items with their question and source synthesis.
- UI: `/research/[id]/quiz` (rounds of 10; unanswered → missed → rest; keyboard 1–4 and Enter; feedback with model answer,
  "Read: <section>" link to `#section-N` and source chips), `/review` (same player over due items).

### M9 — Library, search, knowledge map (2026-12-18)
- `GET /api/library?q&tag&sort=created|title|opened|papers&dir`: list with paper counts, visibility, last opened;
  search uses the `search_library` RPC (synthesis text + title + tags + commentary, notes, paper titles) plus a topic/tag
  match, best match first. Search snippets are split on `<b>` server marks, never rendered as HTML.
- `GET /api/graph?tag&from&to`: nodes (syntheses, papers ≤ 400, tags) and edges (uses, cites, similar via
  `similar_paper_pairs` cosine > 0.75, tagged); a pair that cites isn't repeated as similar.
- Opening a synthesis stamps `collections.last_opened_at`. Tags are edited with `PATCH /api/research/[id]`.
- UI: `/library` (explorer table on desktop, cards on phone, sortable headers, tag chips, inline tag editor with
  suggestions), `/map` (react-force-graph-2d loaded only on that page, tag + year filters, papers/tags toggles, legend,
  tap a node to open it; colours follow the theme).

### M10 — Sharing + PDF (2026-12-18)
- `POST /api/research/[id]/publish {public}`: private by default; publishing needs `flag_public_pages` and the
  `public_pages` entitlement; slug = readable title + 6 random chars, kept when unpublished so the link comes back.
  Slug clashes are retried on the unique index (other users' slugs are invisible under RLS).
- `/r/[slug]` (no sign-in): loaded through `get_public_synthesis` (security definer, public rows of non-suspended
  owners only, no plain text/notes/uploaded text), then filtered again by `toPublic` (uploaded sources keep only
  title/authors/year; citations rewritten from the reference list). Rendered as plain server React (no editor JS),
  references with DOI/OA links and abstract-only marks, the latest saved MP3 via a 6 h signed URL, OG/Twitter metadata
  and a generated social image (`opengraph-image.tsx`), "Made with Paperyth" footer.
- PDF: `@react-pdf/renderer` (lazy-loaded) with built-in Times/Helvetica/Courier: title page, commentary, sections,
  author-year citations with reference numbers, numbered references with DOIs, † for abstract-only. Preview on desktop,
  download everywhere.
- Synthesis toolbar now: Listen · Quiz · Share · PDF.

### M11 — Admin panel (2026-12-18)
- Guard (`src/lib/admin/guard.ts`): `/admin` and `/api/admin/*` need `profiles.role = 'admin'` **and** a second factor:
  aal2 (passkey or authenticator app), or a live `admin_step_up` row for this session (15 min) from a recovery code or,
  only when `admin_email_fallback` is on, an emailed 6-digit code. Non-admins get 404; admins without a factor get
  403 `mfa_required`. Every admin write goes through `audit()`, which fails the request if the log write fails.
- Email codes are HMAC-hashed (`CODE_SECRET`, falls back to the service key), single-use, expire in 10 min, lock after
  5 wrong tries, and are rate-limited (1 per 60 s, 3 per 15 min). Recovery codes: 10, format XXXXX-XXXXX, single-use.
- Screens (`src/features/admin/*`, `src/app/admin/*`): Dashboard (users, syntheses, AI calls/failures today, storage),
  Users (search, plan, role, suspend, entitlement overrides; you can't demote or suspend yourself), Invites + waitlist,
  AI providers (enable, priority, model, tasks, tiers, limits, costs, a live test call), Plans & pricing
  (entitlements form, prices per gateway), Payments (read-only lists + the `payments_enabled` switch), Settings & flags,
  Moderation (unpublish with a reason → owner notified in-app and by email), Audit log (filter, pages), Security
  (wizard: passkey → authenticator app → recovery codes shown once; remove lost factors).
- Limit messages everywhere now read "You've reached today's research limit (3). It resets at HH:MM."
- Tests: `tests/admin.test.ts` (404 for non-admins, mfa_required without aal2, email fallback off by default, code
  expiry/lockout/single use, recovery codes, audit rows, self-lockout prevention, settings validation).

How to check: set `ADMIN_BOOTSTRAP_EMAIL` to your email, sign in, open `/admin` → it asks you to set up a passkey or
authenticator app → after that the panel opens. Create recovery codes on Security. Flip a flag in Settings and see
it in the Audit log. Sign in as a normal user and open `/admin` → 404.
