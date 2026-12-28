# Paperyth — Architecture

## Principle

The **browser orchestrates**; the server does **short, idempotent steps**; heavy free work (embeddings, TTS, PDF parsing and export) runs **on the user's device**. Exception: open-access PDFs of papers are read on the server (`src/lib/research/fulltext.ts`, unpdf), once per paper and shared by all users, because the text then feeds every note. Every pipeline step writes its result to the DB, so a run can pause (quota, closed tab) and resume.

```
Browser (Next.js PWA)
  ├─ speech-to-text (Web Speech API → fallback: /api/stt → Groq Whisper)
  ├─ embeddings.worker (Transformers.js, all-MiniLM-L6-v2, 384-d)
  ├─ tts.worker (kokoro-js, WebGPU → WASM fallback)
  ├─ pdf.worker (pdfjs-dist text extraction for uploads)
  └─ PDF export (@react-pdf/renderer)
        │  calls one short route per step
Vercel API routes
  plan → search → rank/snowball → notes → outline → section(s) → validate → quiz
        │
External (free tiers)
  OpenAlex · CORE · Groq / Gemini / OpenRouter · Supabase (DB, Auth, Storage)
```

## Free-tier facts the design depends on (Dec 2026, re-check consoles)
- Vercel Hobby: free, non-commercial only.
- Supabase Free: 500 MB DB, 1 GB file storage, 2 projects; **pauses after 7 days inactive**, so there's a keep-alive cron.
- OpenAlex: key required; $1/day free usage. Use `per_page=100` and batch lookups.
- CORE API v3: free with a key; rate limited.
- Groq free: about 30 RPM, about 1,000 RPD and low tokens-per-minute on the bigger models (limits may drop). It's the primary engine.
- Gemini free: low RPD (about 20/day on Flash) but larger TPM. Use it for big single calls.
- Paystack: no monthly fee; charges a fee per successful transaction only. Test mode is free.
- OpenRouter `:free`: 20 RPM, 50/day with $0 lifetime spend. Last resort.
- Groq Whisper free: speech-to-text fallback.

## Adapters (swappable services)

```ts
interface LLMProvider  { id; chat(req): Promise<LLMResult>; estimateCost(tokensIn, tokensOut): number }
interface TTSEngine    { id; runsOn: 'browser'|'server'; synthesize(text, voice): AsyncIterable<AudioChunk> }
interface STTEngine    { id; runsOn: 'browser'|'server'; transcribe(audio): Promise<string> }
interface PaperSource  { id; search(q, filters); getByIds(ids); fullText?(id) }
interface PaymentGateway {
  id; createCheckout({user, planPrice, interval, callbackUrl}): Promise<{url, reference}>;
  verifyWebhook(rawBody, headers): boolean; parseEvent(rawBody): BillingEvent;
  cancelSubscription(subId): Promise<void>; manageUrl?(subId): Promise<string>;
}
```
Now: Groq, Gemini, OpenRouter (LLM); Kokoro in the browser (TTS); Web Speech plus Groq Whisper (STT); OpenAlex and CORE (papers); Paystack (payments). A paid AI later (Claude, OpenAI, paid Gemini, a hosted TTS) = one new adapter file + key in env + a row enabled in admin.

## Entitlements and per-user limits (`src/lib/entitlements.ts`)
- `can(user, feature)` → boolean; `limit(user, key)` → number; `consume(user, key, n)` → `{ok, remaining, resetsAt}` (atomic, via an RPC).
- The effective entitlements are the plan's entitlements merged with any user overrides set by an admin.
- Keys (examples): `syntheses_per_day`, `syntheses_per_month`, `max_length` (short|medium|long), `podcast_mode`, `quiz_generations_per_day`, `uploads_per_month`, `cloud_audio_mb`, `public_pages`, `ai_tier` (`free_only`|`paid_first`).
- Every AI-using route calls `consume` before the router; the router receives `ai_tier` so free users never reach paid models.
- Seeded Free plan (adjustable in admin): 3 syntheses/day, long allowed, podcast on, 5 quiz generations/day, 10 uploads/month, 200 MB cloud audio, public pages on, `free_only`.

## LLM router (`src/lib/llm/router.ts`)
- Provider config is read from the `ai_providers` table (cached 60s), with env vars as defaults. Rows hold: provider, model, tasks, priority, enabled, is_paid, rpm/rpd/tpm limits, cost per million tokens in/out, and the allowed ai_tiers.
- `callLLM({ task, messages, json, maxTokens, aiTier, userId })` picks providers from a per-task preference list:
  - `plan`, `note`, `quiz`, `grade`, `podcast`: Groq → Gemini → OpenRouter
  - `outline`, `section`: Gemini → Groq → OpenRouter (bigger context per call)
- Before calling, it checks the `llm_usage` table (requests and tokens per provider per day/minute) against limits in env/config and skips exhausted providers.
- On 429/5xx/timeout it records the failure and tries the next provider. If all are exhausted, it returns `{ status: 'quota_exhausted', retryAfter }`. The step is marked `paused` and the UI shows when it resumes.
- Providers use OpenAI-compatible endpoints where possible (Groq, OpenRouter) plus Google's Gemini REST. Model IDs come from env vars.
- JSON mode plus zod parsing, with one repair retry.
- `paid_first` users try enabled paid providers first, then free ones; `free_only` users never get paid providers.
- Logs every call to `llm_usage` (user, provider, model, task, tokens in/out, estimated cost, ok/error), so you know the real AI cost per user before setting prices.

## Payments (`src/lib/payments/`)
- Built in full but gated by the `payments_enabled` setting (default false). When it's off, pricing/upgrade UI is hidden and checkout routes return 404.
- **Paystack adapter first.** Checkout uses Paystack Transaction Initialize with a Paystack Plan code (subscriptions), then a redirect to the Paystack page, then the callback page, which verifies the transaction.
- **Webhook** `/api/billing/webhook/[gateway]`: raw body, verify signature (Paystack: HMAC-SHA512 of the body with the secret key, compared to `x-paystack-signature`), store the event in `billing_events` (unique by gateway event id, so it's idempotent), then update `subscriptions` and `user_plans`. Events handled: `charge.success`, `subscription.create`, `subscription.not_renew`, `subscription.disable`, `invoice.payment_failed`.
- Lifecycle: active → past_due (grace period, default 3 days, set in admin) → canceled at period end → back to Free. Upgrades take effect immediately; downgrades at period end.
- Billing routes: `/api/billing/checkout`, `/api/billing/cancel`, `/api/billing/portal`, `/api/billing/webhook/[gateway]`.
- Tests use Paystack test-mode fixtures; never live keys.

## Authentication
- Supabase Auth with Google OAuth, email magic link and **passkeys** (first-factor sign-in; Supabase beta, opt-in on the client; behind the `passkeys_enabled` flag). Relying party ID = the app's host (`localhost` in dev, `*.vercel.app` in production). If the domain changes later (e.g. a custom domain), users must re-register passkeys, so keep magic link and Google as always-available fallbacks.
- **MFA factors** via `supabase.auth.mfa`: TOTP (stable) and WebAuthn/passkey as a second factor (experimental). Recovery codes where supported.
- **Regular users:** MFA optional (Settings → Security).
- **Admins:** must reach `aal2`. Enrolment wizard at first admin login: 1) passkey (WebAuthn factor), 2) authenticator app (TOTP) as backup, 3) save recovery codes. If the WebAuthn factor API fails or changes, TOTP keeps admin access working.
- **Email-code fallback (custom, off by default via `admin_email_fallback`):** 6-digit code, hashed in `email_codes` (10-minute expiry, 5 attempts, rate-limited), sent through the email adapter. On success it sets a server-side `admin_step_up` record bound to the session for 15 minutes. The admin guard accepts `aal2` OR a valid step-up record. Every use is written to `audit_log` and emailed to the admin.

## Email (`src/lib/email/`)
- `EmailSender` adapter: `send({ to, subject, html, text })`.
- Now: **Gmail SMTP** (nodemailer, `smtp.gmail.com:465`, a dedicated Gmail account with 2-Step Verification on and an app password). Personal Gmail allows about 500 emails a day. No domain needed.
- Supabase Auth emails (magic links, invites, confirmation) use the **same Gmail account as Supabase's custom SMTP** (configured in the dashboard). That replaces Supabase's built-in test sender, which is limited to project team members and a tiny hourly rate. After enabling custom SMTP, raise "emails per hour" in Supabase Auth rate limits to fit.
- App emails (invites, admin codes, moderation notices, billing receipts) go through `EmailSender` from server code, logged in `email_log` (to, template, status, error).
- Templates: simple branded HTML in `src/lib/email/templates/`. No link tracking (it can break magic links).
- Later: buy a domain → add a Resend (or similar) adapter → switch in admin and in Supabase SMTP. No feature code changes.

## Admin (`/admin`)
- Server-side guard: `profiles.role = 'admin'` AND (session `aal = 'aal2'` OR a valid email step-up record). Otherwise redirect to the security wizard / verify screen.
- Admin API routes use the service-role client only after the guard passes; each mutation writes to `audit_log`.
- Sections: dashboard, users, invites, AI providers, plans and pricing, payments, settings and flags, moderation, audit log (see PRODUCT_SPEC.md).

## Pipeline steps (API routes, all POST, all auth-required, all idempotent)

| Route | Does | Calls |
|---|---|---|
| `/api/research` | create collection (topic, date range, level, thesis, length) + job | DB |
| `/api/research/[id]/plan` | idea → search plan JSON (concepts, synonyms, 3–5 queries, years) | LLM ×1 |
| `/api/research/[id]/search` | run queries against OpenAlex (+ CORE for full-text availability), upsert `papers`, return candidates (≤100) | OpenAlex, CORE |
| `/api/research/[id]/rank` | receives browser-computed embeddings for the intent and candidates; scores = similarity + log(citations) + full-text bonus + era-mix; applies the hybrid OA rule; snowball via `referenced_works`; saves the proposed set with reasons | OpenAlex batch |
| `/api/research/[id]/papers` | curate: add/remove/upload (uploaded text arrives already extracted) | DB |
| `/api/papers/[id]/note` | structured note per paper (cached globally; uploads are cached privately) | LLM ×1 |
| `/api/research/[id]/outline` | outline from notes + thesis + level + length | LLM ×1 |
| `/api/research/[id]/section` | writes section N from relevant notes only | LLM ×1 per section |
| `/api/research/[id]/finalize` | validates citations, builds references, saves AI original + editable doc | DB |
| `/api/research/[id]/quiz` | question bank | LLM ×1–2 |
| `/api/quiz/[id]/grade` | marks short/spoken answers | LLM ×1 |
| `/api/audio/script` | turns synthesis or paper into narration or a two-host script | LLM ×0–1 (narrator mode is rule-based) |
| `/api/stt` | Whisper fallback transcription | Groq |
| `/api/health` | DB ping for keep-alive | DB |

Each route aims to finish well inside Vercel Hobby's function time limit. Set `maxDuration` per route as the plan allows.

### Client orchestrator
`features/research/usePipeline.ts` reads `jobs.steps`, runs the next pending step, retries with backoff, shows progress, and on reload resumes from the last completed step. Sections are written one per call; while waiting on a per-minute limit the UI shows a countdown.

## Hybrid source rule (rank step)
1. Target N papers (Long: 15–20, Medium: 10–12, Short: 6–8).
2. Fill with open-access full-text papers in the date range, best score first.
3. If fewer than N, add abstract-only papers (`has_fulltext=false`), best score first.
4. Mix: at least about 25% "foundational" (older or highly cited) unless the date range forbids it.
5. Snowball: any paper cited by ≥3 candidates gets added (counts toward N) and is marked `cornerstone`.

Full text: from CORE when available (download text, store trimmed text up to about 60k chars). Notes use full text where present, else the abstract.

## Citation tokens and validation (critical)
- Notes and sections refer to papers by **local aliases** `P1…Pn`, mapped to `papers.id` in `collection_papers.alias`.
- The section prompt only allows tokens in the form `[[P3]]` or `[[P3,P7]]`.
- `lib/citations/validate.ts`:
  - parses all tokens; any alias not in the collection is **removed** and logged in `syntheses.validation_report`.
  - if more than 20% of a section's tokens were invalid, or a paragraph has no valid citation where it makes a factual claim (heuristic: sentences containing "found", "argues", "shows", years), regenerate that section once with the report attached.
  - rendering turns tokens into citation chips ("Adeyemi (2019)") linking to `/papers/[id]`; abstract-only papers get a badge.
- Unit tests: fake alias removed, mixed valid/invalid, malformed tokens, no tokens.

## Data model (Postgres; all user tables have RLS `user_id = auth.uid()`)

```sql
create extension if not exists vector;

profiles(id uuid pk references auth.users, display_name text, username text unique, bio text,
  role text default 'user' check (role in ('user','admin')), suspended bool default false, created_at)

-- plans, limits, payments
plans(id text pk, name text, description text, entitlements jsonb, is_public bool, sort int, active bool)
plan_prices(id uuid pk, plan_id text, gateway text, currency text, interval text,  -- month|year
  amount_minor int, gateway_plan_code text, active bool)
user_plans(user_id uuid pk, plan_id text default 'free', status text,              -- active|past_due|canceled
  current_period_end timestamptz, overrides jsonb, updated_at)
usage_counters(user_id uuid, key text, period text, period_start date, used int,
  primary key (user_id, key, period, period_start))
subscriptions(id uuid pk, user_id uuid, gateway text, gateway_subscription_id text, gateway_customer_id text,
  plan_price_id uuid, status text, current_period_end timestamptz, cancel_at_period_end bool, created_at, updated_at)
payments(id uuid pk, user_id uuid, gateway text, reference text unique, amount_minor int, currency text,
  status text, raw jsonb, created_at)
billing_events(id uuid pk, gateway text, event_id text, type text, payload jsonb, processed_at,
  unique (gateway, event_id))

-- admin and config
ai_providers(id uuid pk, provider text, model text, tasks text[], priority int, enabled bool, is_paid bool,
  rpm int, rpd int, tpm int, cost_in_per_m numeric, cost_out_per_m numeric, tiers text[], updated_at)
app_settings(key text pk, value jsonb, updated_at)     -- payments_enabled, invite_only, grace_days, flags…
invites(id uuid pk, email text, code text unique, invited_by uuid, used_by uuid, created_at, used_at)
waitlist(id uuid pk, email text unique, note text, created_at)
moderation_actions(id uuid pk, synthesis_id uuid, admin_id uuid, action text, reason text, created_at)
audit_log(id bigserial pk, admin_id uuid, action text, target text, details jsonb, created_at)
notifications(id uuid pk, user_id uuid, kind text, body text, read_at, created_at)
email_codes(id uuid pk, user_id uuid, purpose text, code_hash text, attempts int default 0,
  expires_at timestamptz, used_at timestamptz, created_at)
admin_step_up(id uuid pk, user_id uuid, session_id text, expires_at timestamptz, created_at)
email_log(id bigserial pk, to_email text, template text, status text, error text, created_at)

collections(            -- one research topic = one synthesis
  id uuid pk, user_id uuid, topic text, thesis text, year_from int, year_to int,
  level text check (level in ('beginner','professional')),
  length text check (length in ('short','medium','long')),
  plan jsonb, status text,             -- draft|discovering|curating|writing|ready|paused|error
  tags text[], created_at, updated_at, last_opened_at)

jobs(id uuid pk, collection_id uuid, user_id uuid, steps jsonb, current_step text,
     status text, paused_until timestamptz, error text, updated_at)

papers(                 -- shared cache, readable by authenticated users, written by server
  id uuid pk, openalex_id text unique, doi text, title text, authors jsonb, year int,
  venue text, abstract text, cited_by_count int, referenced_works text[],
  oa_url text, core_id text, has_fulltext bool, fulltext text, embedding vector(384),
  source text default 'openalex', created_at)

user_documents(         -- uploaded PDFs, private
  id uuid pk, user_id uuid, title text, authors text, year int, text text,
  embedding vector(384), created_at)

collection_papers(collection_id uuid, paper_id uuid null, document_id uuid null,
  alias text, status text,            -- proposed|kept|removed
  reason text, score real, is_cornerstone bool, is_abstract_only bool,
  primary key (collection_id, alias))

paper_notes(paper_id uuid pk, note jsonb, model text, created_at)       -- shared cache
document_notes(document_id uuid pk, user_id uuid, note jsonb, created_at)

syntheses(id uuid pk, collection_id uuid unique, user_id uuid, title text,
  outline jsonb, sections jsonb,       -- [{index, heading, status, ai_text}]
  ai_original jsonb,                   -- TipTap JSON snapshot
  doc jsonb,                           -- current edited TipTap JSON
  commentary jsonb, commentary_position text default 'top',
  validation_report jsonb, word_count int,
  visibility text default 'private', public_slug text unique, published_at,
  search tsvector, updated_at)

annotations(id uuid pk, synthesis_id uuid, user_id uuid, kind text,   -- highlight|note
  anchor jsonb,                        -- {from,to, quote, prefix, suffix}
  body text, audio_url text, created_at)

audio_assets(id uuid pk, user_id uuid, owner_type text, owner_id uuid,  -- synthesis|paper
  mode text, voice text, chapters jsonb, storage_path text, duration_s int, created_at)

quizzes(id uuid pk, synthesis_id uuid, user_id uuid, questions jsonb, created_at)
quiz_attempts(id uuid pk, quiz_id uuid, user_id uuid, question_id text, answer text,
  correct bool, score real, feedback text, created_at)
review_items(user_id uuid, quiz_id uuid, question_id text, ease real, interval_days int,
  due_at timestamptz, reps int, primary key (user_id, quiz_id, question_id))   -- SM-2

paper_links(source_id uuid, target_id uuid, kind text,  -- cites|similar
  weight real, primary key (source_id, target_id, kind))

llm_usage(id bigserial pk, user_id uuid, provider text, model text, task text, tokens_in int,
  tokens_out int, est_cost_usd numeric, ok bool, error text, created_at)
```

Indexes: `papers.embedding` (hnsw, cosine), `syntheses.search` (gin), `collections(user_id, created_at desc)`, `review_items(user_id, due_at)`.

RLS notes: users read their own `user_plans`, `subscriptions`, `payments`, `usage_counters` and `notifications`, and read active public `plans`/`plan_prices`. Users can't write any billing, plan, admin or config table; only server code (service role) after checks can.

Public pages: `syntheses` rows with `visibility='public'` are readable by anyone via a security-definer view or RPC that returns only public fields (never uploaded document text).

## Browser workers
- **embeddings.worker**: `Xenova/all-MiniLM-L6-v2` (quantized). Embeds the intent and candidate title+abstract and returns 384-d vectors. The model is cached by the browser after the first load.
- **tts.worker**: `onnx-community/Kokoro-82M-v1.0-ONNX`, WebGPU if available, else WASM. Generates per chapter, plays chunks as they're ready, encodes to MP3 (lamejs, mono, about 64 kbps), uploads to Storage `audio/{user}/{id}.mp3`. Settings shows storage used against the 1 GB budget.
- **pdf.worker**: pdfjs-dist text extraction for uploads; only the text is sent to the server, never the file.

## Speech to text
Web Speech API (Chrome, Edge, Safari) where available. Otherwise, or if the user prefers, record with MediaRecorder and POST to `/api/stt` (Groq Whisper, ≤25 MB).

## Editor and annotations
TipTap (free core). A custom inline `citation` node holds `{alias, paperId, abstractOnly}`. Annotations anchor by position plus a text quote (prefix/suffix) so they survive edits. Commentary is a separate TipTap doc.

## Knowledge map
Nodes: syntheses, papers, tags. Edges: synthesis→paper, paper→paper (`cites`, `similar` with cosine > 0.75), synthesis→tag. Rendered with `react-force-graph-2d`, lazy-loaded. Filters: by tag and by date.

## Search
Postgres full-text (`syntheses.search` covers title, text, tags and commentary; plus paper titles via join). Semantic search (query embedded in the browser, then pgvector) is a polish extra.

## PDF
`@react-pdf/renderer`: title page (title, researcher, date, topic, date range), commentary, sections, numbered references with DOIs/links, abstract-only marks. Preview in-app, then download.

## Keep-alive
`.github/workflows/keepalive.yml` runs a cron every 3 days that calls `GET {APP_URL}/api/health` with a secret header. The route runs `select 1` through Supabase.

## Env vars
See `.env.example`.
