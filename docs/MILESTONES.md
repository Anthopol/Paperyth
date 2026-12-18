# Paperyth — Milestones

Rules: one milestone per session. Order inside each: **Backend → Tests → Frontend**. Present a plan first, wait for approval. Finish with typecheck, lint, test and build all passing, then update `docs/PROGRESS.md`.

---

## M0 — Foundation
**Backend**
- Next.js (App Router, TS strict), Tailwind, shadcn/ui, ESLint, Prettier, npm scripts from CLAUDE.md. The repo already holds CLAUDE.md, docs/, .env.example and .gitignore, so scaffold create-next-app in a temporary folder and move its files in. Don't overwrite the existing files (merge .gitignore).
- Supabase clients (browser, server, admin). Migration `0001_init.sql` with the full schema from ARCHITECTURE.md, RLS policies, indexes, pgvector.
- Auth: Google + email magic link, `/auth/callback`, middleware protecting app routes, `profiles` row on first sign-in.
- Passkeys: sign in with passkey + "Add a passkey" in Settings → Security (Supabase beta, behind `passkeys_enabled`, default on). Optional user MFA (passkey or TOTP) in the same screen.
- Email: `EmailSender` interface + Gmail SMTP adapter (nodemailer), `email_log`, base branded template. Write down in PROGRESS.md the manual step "Supabase → Auth → SMTP settings → Gmail" and the raised email rate limit.
- Adapter interfaces (`LLMProvider`, `TTSEngine`, `STTEngine`, `PaperSource`, `PaymentGateway`) in `src/lib/*/types.ts`.
- `lib/llm/router.ts` with Groq, Gemini and OpenRouter adapters. Config comes from `ai_providers` (seeded from env), with the `llm_usage` logger (per user, with estimated cost), the quota check, fallback and ai_tier filtering.
- `lib/entitlements.ts` (`can`, `limit`, `consume` via an atomic RPC), seeded `free` plan, `user_plans` row on sign-up, `lib/settings.ts` (app_settings cache, seeded `payments_enabled=false`, `invite_only=true`).
- Invite-only sign-up gate (invite code or admin-created invite); suspended users are blocked. The email in `ADMIN_BOOTSTRAP_EMAIL` bypasses the invite gate and gets `role='admin'` on first sign-in.
- `/api/health`, `.github/workflows/keepalive.yml`, `.github/workflows/ci.yml` (typecheck, lint, unit tests).
**Tests**
- Router: fallback on 429, all exhausted → `quota_exhausted`, JSON repair retry, usage logged (providers mocked), `free_only` never reaches a paid provider.
- Entitlements: `consume` is atomic under concurrent calls, resets per period, and user overrides beat plan values.
- RLS smoke test notes in PROGRESS.md (manual check steps).
**Frontend**
- App shell: top bar, sidebar (New research, Library, Review, Settings), light/dark theme, serif + mono typography, sign-in page.
**Done when** Francis can sign in with Google and with a magic link, locally and on Vercel.

## M1 — Discovery
**Backend**: `/api/research`, `/plan`, `/search` (OpenAlex + CORE clients with retries and per_page=100), `/rank` (scores, hybrid OA rule, era mix, snowball), `jobs` steps.
**Tests**: OpenAlex/CORE clients with fixtures; ranking (hybrid rule fills with abstract-only only when needed; date range respected; cornerstone detection); plan JSON schema.
**Frontend**: New research screen (topic, date range, level, thesis, length); editable plan chips; embeddings worker; live progress list; `usePipeline` with resume.
**Done when** a typed topic produces a ranked, reasoned set of real papers in under about a minute.

## M2 — Curate
**Backend**: `/papers` add/remove; search-more endpoint; user_documents upload (text only).
**Tests**: curation state changes; uploaded text never readable by other users (RLS test).
**Frontend**: paper cards with badges (Full text / Abstract only / Cornerstone / Uploaded) and reasons; keep/remove; search-more; PDF upload with pdf.worker; "Write synthesis" button.
**Done when** Francis can shape the set and upload his own PDF.

## M3 — Paper notes + paper pages
**Backend**: `/api/papers/[id]/note` with the global cache; batch runner for the collection; `paper_links` (cites) written from referenced_works.
**Tests**: cache hit skips the LLM; note schema; uploads cached privately.
**Frontend**: `/papers/[id]`: metadata, brief, original link, related papers, "cited in" list.
**Done when** every kept paper has a readable brief page.

## M4 — Synthesis
**Backend**: `/outline`, `/section` (one per call, relevant notes only), `/finalize` (citation validation, references, TipTap JSON, word count, tags suggestion). Pause/resume on quota.
**Tests**: citation validation suite (fake alias removed, malformed tokens, regeneration trigger); section prompt includes only valid aliases; finalize is idempotent.
**Frontend**: writing progress screen (section by section, countdown when rate-limited); synthesis reader with citation chips linking to paper pages, abstract-only badges, references list, Beginner/Professional shown.
**Done when** a long, fully cited synthesis appears and every citation opens a real paper page.

## M5 — Ownership: edit, annotate, commentary
**Backend**: save `doc`, keep `ai_original`, annotations CRUD, commentary save, revert-to-AI.
**Tests**: annotations anchor after edits (quote fallback); RLS on annotations.
**Frontend**: TipTap editor with a citation node (citations can be moved but not invented: a picker only lists collection papers); highlight and margin notes (sidebar on desktop, bottom sheet on phone); commentary editor with top/bottom placement; "compare with AI original".
**Done when** Francis can rewrite, highlight, note and add his commentary.

## M6 — Audio
**Backend**: `/api/audio/script` (narrator: rule-based conversion of citation tokens to spoken form; podcast: LLM two-host script); audio_assets; Storage upload.
**Tests**: citation-to-speech conversion; podcast script schema; chapter mapping.
**Frontend**: tts.worker (Kokoro, WebGPU/WASM), mode picker (One narrator / Two-host podcast) each time, voice choice, chunked playback, chapters, speed, resume position, MP3 upload, storage meter. Read Aloud on paper pages too.
**Done when** Francis can listen to a synthesis on his phone and laptop.

## M7 — Voice input
**Backend**: `/api/stt` (Groq Whisper).
**Tests**: route validation, size limit.
**Frontend**: `useSpeechInput` (Web Speech API → MediaRecorder fallback). Mic on the research input, on annotations (voice notes saved as text plus optional audio), ready for quiz answers.
**Done when** Francis can start research and add notes by voice.

## M8 — Quiz
**Backend**: `/quiz` (bank of 20–30, AI-chosen mix: mostly MCQ, plus short answer, flashcards, spoken), `/grade`, SM-2 scheduling into `review_items`.
**Tests**: quiz schema; MCQ scoring; SM-2 intervals; grading response schema.
**Frontend**: quiz player (rounds of 10), flashcard mode, short answer, spoken answer via mic, feedback with links back to the cited section, a Review screen for due items.
**Done when** Francis can take a mixed quiz and see missed items return in Review.

## M9 — Library, search, knowledge map
**Backend**: list endpoint (sort, filter by tag), full-text search, tags edit, graph endpoint (nodes and edges, `similar` links computed with pgvector).
**Tests**: search ranking; graph endpoint shape; RLS.
**Frontend**: Explorer-style list (date, title, tags, papers, visibility); search bar; tag editing; knowledge map view (react-force-graph-2d, lazy-loaded) with filters; tap a node to open it.
**Done when** Francis can find any past research and browse the growing map.

## M10 — Sharing + PDF
**Backend**: publish/unpublish (slug), public read RPC (public fields only), OG metadata.
**Tests**: private items never reachable publicly; uploaded document text never in the public payload.
**Frontend**: visibility toggle (private by default), public blog page `/r/[slug]` (commentary, synthesis, linked references, audio player, "Made with Paperyth" footer), PDF preview and download with @react-pdf/renderer.
**Done when** a public link opens on a phone without signing in and the PDF prints cleanly.

## M11 — Admin panel
**Backend**: admin guard (role + aal2, or email step-up when `admin_email_fallback` is on), email-code service (`email_codes`, hashing, expiry, attempts, rate limit), `admin_step_up`, admin API for users (plan change, overrides, suspend, role), invites and waitlist, ai_providers CRUD + test call, plans/plan_prices CRUD, app_settings and flags, moderation (unpublish + notify owner), dashboard stats, audit_log on every mutation.
**Tests**: non-admin and admin-without-MFA are blocked from every admin route; email code expires, locks after 5 attempts and is single-use; the email fallback is refused when the setting is off; every mutation writes audit_log; unpublish removes public access.
**Frontend**: admin security wizard (1. passkey, 2. authenticator app backup, 3. recovery codes), verify screen (passkey button first, "use authenticator app" link, "email me a code" only if enabled); branded `/admin` with dashboard, users, invites, AI providers, plans and pricing, payments (read-only until M12), settings/flags, moderation, audit log. Limit-reached messages in the app now show the reset time.
**Done when** Francis can enter admin with his fingerprint (and with the authenticator app as backup), switch a model off, change a user's limits and unpublish a page, and each action appears in the audit log.

## M12 — Payments (built, switched off)
**Backend**: Paystack adapter (initialize, verify, webhook signature, cancel, manage link), `/api/billing/*`, webhook processing with idempotency, subscription lifecycle (active, past_due with grace, cancel at period end, back to Free), payments and invoices records, admin payments views (subscriptions, events), the `payments_enabled` gate.
**Tests**: valid/invalid webhook signature; duplicate event ignored; charge.success upgrades the plan; failed renewal → past_due → Free after grace; checkout returns 404 when payments are disabled; all with Paystack test fixtures.
**Frontend**: pricing page, upgrade buttons on limit messages, checkout redirect + callback page, billing page (plan, renewal, invoices, cancel). All hidden while `payments_enabled=false`.
**Done when** a full test-mode subscription works end to end with the switch on, and nothing about payments is visible with the switch off.

## M13 — Polish
PWA (manifest, icons, service worker), offline reading of saved syntheses and cached audio, settings (usage today per provider, storage meter, default level/length), empty and error states everywhere, accessibility pass, performance (lazy workers, route-level code splitting), optional semantic search, Playwright happy-path suite.
**Done when** the app installs on phone and laptop and the full flow passes e2e.
