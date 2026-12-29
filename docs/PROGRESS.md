# Paperyth — Progress Log

Claude Code: update this file at the end of every milestone.

| Milestone | Status | Date |
|---|---|---|
| M0 Foundation | done | 2026-12-18 |
| M1 Discovery | done | 2026-12-18 |
| M2 Curate | done | 2026-12-18 |
| M3 Paper notes + pages | done | 2026-12-18 |
| M4 Synthesis | done | 2026-12-18 |
| M5 Ownership | done | 2026-12-18 |
| M6 Audio | done | 2026-12-18 |
| M7 Voice input | done | 2026-12-18 |
| M8 Quiz | done | 2026-12-18 |
| M9 Library + map | done | 2026-12-18 |
| M10 Sharing + PDF | done | 2026-12-18 |
| M11 Admin panel | done | 2026-12-18 |
| M12 Payments (off by default) | done | 2026-12-18 |
| M13 Polish | done | 2026-12-18 |

## Manual setup

Everything below is free. Do it in this order. Dashboard menu names move around now and then; if one has moved,
look for the closest match. Nothing here needs a card except Paystack (step 12), and that's only for real payments later.

### 0. What you'll end up with

| Where | What goes there |
|---|---|
| `.env.local` (your machine, never committed) | all env vars in step 7 |
| Vercel → Project → Settings → Environment Variables | the same env vars, with the production `NEXT_PUBLIC_APP_URL` |
| Supabase dashboard | migration, auth URLs, Google provider, MFA, custom SMTP |
| Google Cloud console | OAuth client for "Sign in with Google" |
| GitHub → repo → Settings → Secrets and variables → Actions | `APP_URL`, `KEEPALIVE_SECRET` |
| Paystack dashboard (later) | test keys, webhook URL, plans |

### 1. Your machine

1. Node.js 22 (LTS) and Git.
2. In the project folder: `npm ci`.
3. Windows notes (this machine):
   - Run Vitest from the path with a **capital C**: in Git Bash use `cd /C/Users/PC/paperyth`. A lowercase `c:` or
     `/c/` path makes Vitest load twice and fail with "failed to find the current suite".
   - `npm run build` (Turbopack) runs out of memory on this machine. Use
     `NODE_OPTIONS=--max-old-space-size=2048 npm run build:webpack` locally. Vercel's normal build works.
   - The build downloads Google Fonts, so it needs internet.

### 2. Make two random secrets

Run this twice and keep both outputs:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- First one → `KEEPALIVE_SECRET`. It protects the keep-alive ping and the daily billing sweep.
- Second one → `CODE_SECRET`. It's the pepper for hashing admin email codes and recovery codes. Never change it after
  admins have made recovery codes, or those codes stop working.

### 3. Supabase (database, auth, storage)

1. Go to https://supabase.com, create a free project and pick the region closest to your users. Save the database password.
2. **API keys** (Project Settings → API Keys; the Project URL is under Data API or the Connect button):
   - Project URL (`https://<ref>.supabase.co`) → `NEXT_PUBLIC_SUPABASE_URL`
   - **Publishable key** (`sb_publishable_…`) → `NEXT_PUBLIC_SUPABASE_ANON_KEY` (safe in the browser; RLS protects data)
   - **Secret key** (`sb_secret_…`, reveal or create one under "Secret keys") → `SUPABASE_SERVICE_ROLE_KEY`
     (**server only**. Never put it in a `NEXT_PUBLIC_` variable.)
   - Older projects can use the **Legacy API Keys** tab instead (`anon` and `service_role`). Use one set, not a mix.
3. **Run the migration.** Use either of these:
   - SQL Editor → New query → paste all of `supabase/migrations/0001_init.sql` → Run.
   - Then the same for `supabase/migrations/0002_reliability.sql` (and any later numbered file, in order).
   - Or the CLI: `npx supabase login`, `npx supabase link --project-ref <your-ref>`, `npx supabase db push`.

   The migration turns on the `vector` (pgvector) and `pgcrypto` extensions itself. If it fails on `create extension`,
   go to Database → Extensions, enable **vector**, and run it again. It also creates the private `audio` storage bucket,
   every table, the RLS policies, the RPC functions, the Free plan, the default settings and the three free AI provider rows.
4. **Check it worked:**
   - Table Editor lists `profiles`, `collections`, `syntheses`, `papers`, `paper_notes` and the rest.
   - Storage shows a bucket called `audio` that is **not** public.
   - SQL Editor → run `select tablename from pg_tables where schemaname = 'public' and not rowsecurity;` → it must
     return **0 rows**. Every table has RLS on.
5. **Auth → URL Configuration:**
   - Site URL: `http://localhost:3000` for now. Change it to your Vercel URL in step 9.
   - Redirect URLs: add both `http://localhost:3000/auth/callback` and `https://<your-app>.vercel.app/auth/callback`.
6. **Auth → Providers → Email:** leave it enabled. This gives magic-link sign-in. "Confirm email" can stay on.
7. **Auth → Providers → Google:** turn it on and paste the Client ID and Client Secret from step 4. The callback URL
   this page shows (`https://<project-ref>.supabase.co/auth/v1/callback`) is what you give Google.
8. **Auth → Multi-Factor (MFA):**
   - Enable **TOTP (authenticator app)**, for both enroll and verify.
   - Enable **WebAuthn / passkeys** as a second factor, if your dashboard offers it.

   Admins need one of these to open `/admin`. TOTP is the reliable one; passkeys as a factor are still marked
   experimental by Supabase.
9. **Passkey sign-in** (first factor, Supabase beta):
   - If the dashboard has a Passkeys / WebAuthn sign-in setting, turn it on.
   - Set the relying party ID to the host only: `localhost` while developing, `<your-app>.vercel.app` in production.
   - Allowed origins: `http://localhost:3000` and `https://<your-app>.vercel.app`.
   - If your project doesn't offer passkey sign-in yet, open Admin → Settings & flags and switch **Passkey sign-in**
     off. Magic link and Google keep working.
   - Passkeys are tied to the domain. If you move to a custom domain later, users have to register them again.
10. **Auth → SMTP Settings (custom SMTP):** Supabase's built-in mailer only sends a few emails an hour, so use the Gmail
    account from step 5:
    - Host `smtp.gmail.com`, port `465`
    - Username: the Gmail address
    - Password: the 16-character App Password
    - Sender email: the same Gmail address
    - Sender name: `Paperyth`

    Then open Auth → Rate Limits and raise "emails sent per hour" to something like 30.
11. Optional: Auth → Email Templates. The default magic-link template works as it is.
12. Free-plan facts:
    - The project pauses after 7 days with no activity. The "Keep Supabase awake" GitHub Action (step 10) prevents that.
    - Storage is 1 GB. The per-user `cloud_audio_mb` limit and the storage meter keep audio in check.

### 4. Google sign-in (free)

1. Open https://console.cloud.google.com and create a project called "Paperyth".
2. APIs & Services → OAuth consent screen (also called "Google Auth Platform → Branding/Audience"):
   - User type: External.
   - App name: Paperyth. Add your support email and developer contact.
   - Scopes: only the defaults (`openid`, `email`, `profile`). These are non-sensitive, so Google doesn't need to review the app.
   - Publish the app ("In production"). Otherwise only the test users you list can sign in.
3. Credentials → Create credentials → OAuth client ID → Web application:
   - Authorized JavaScript origins: `http://localhost:3000` and `https://<your-app>.vercel.app`
   - Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback`, copied exactly from Supabase.
4. Copy the Client ID and Client Secret into **Supabase** → Auth → Providers → Google. They are **not** app env vars.

### 5. Email (Gmail App Password, free)

1. Create a dedicated Gmail account (for example `paperyth.app@gmail.com`).
2. Turn on 2-Step Verification for it (myaccount.google.com → Security).
3. Go to https://myaccount.google.com/apppasswords, create an app password named "Paperyth", and copy the 16 characters
   **without spaces**.
4. Put the address in `SMTP_USER` and the App Password in `SMTP_PASS`. Leave `SMTP_HOST=smtp.gmail.com` and `SMTP_PORT=465`.
5. Use the same credentials in Supabase custom SMTP (step 3.10).
6. The app sends its own emails through these settings: invites, admin email codes, admin security notices, moderation
   notices and payment receipts. Each send is logged in the `email_log` table. Gmail allows roughly 500 emails a day.

### 6. Paper sources and AI keys (all free)

| Env var | Where to get it |
|---|---|
| `OPENALEX_API_KEY` | https://openalex.org: create an account, then Settings → API key. |
| `CORE_API_KEY` | https://core.ac.uk/services/api: register and the key arrives by email. |
| `GROQ_API_KEY` | https://console.groq.com → API Keys. |
| `GROQ_MODEL` | console.groq.com → Models: copy the ID of a current large instruct/chat model. Not hard-coded on purpose. |
| `GROQ_WHISPER_MODEL` | Defaults to `whisper-large-v3-turbo`. Check that it's still on the Groq models page. Used for voice-input fallback. |
| `GEMINI_API_KEY` | https://aistudio.google.com → Get API key. |
| `GEMINI_MODEL` | The ID of a current free-tier "Flash" model from the AI Studio model list. |
| `OPENROUTER_API_KEY` | https://openrouter.ai → Keys. |
| `OPENROUTER_MODELS` | Comma-separated model IDs that end in `:free`, best first, from https://openrouter.ai/models (filter: free). |

- Set at least one LLM provider. With all three, the router falls back on 429/5xx and the free quota goes further.
- Each provider's model can also be changed per row later in Admin → AI providers, with no redeploy.
- Leave `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_MODEL` and `OPENAI_MODEL` empty. Paid adapters aren't
  written (CLAUDE.md: only when you ask).
- The seeded per-provider limits (requests/minute, requests/day, tokens/minute) are estimates. Compare them with each
  console's current free-tier limits and edit them in Admin → AI providers.

### 7. `.env.local`, every variable

Copy `.env.example` to `.env.local` and fill it in:

| Variable | Required | Browser-visible | Value |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | yes | yes | `http://localhost:3000` locally; `https://<your-app>.vercel.app` on Vercel (no trailing slash). Used for links in emails, Paystack callbacks and OG tags. |
| `KEEPALIVE_SECRET` | yes | no | Step 2. Must match the GitHub secret. |
| `CODE_SECRET` | yes | no | Step 2. Falls back to the service key if empty, but set it. |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | yes | Step 3.2 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | yes | Step 3.2 |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | **no** | Step 3.2. Server only. |
| `OPENALEX_API_KEY` | yes | no | Step 6 |
| `CORE_API_KEY` | recommended | no | Step 6. Without it, there's no CORE full text and ranking leans on abstracts. |
| `GROQ_API_KEY`, `GROQ_MODEL` | at least one LLM | no | Step 6 |
| `GROQ_WHISPER_MODEL` | no | no | Default `whisper-large-v3-turbo` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | at least one LLM | no | Step 6 |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODELS` | at least one LLM | no | Step 6 |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` (+ `_MODEL`) | no | no | Leave empty |
| `PAYSTACK_SECRET_KEY` | only for payments | **no** | Step 12. Test key `sk_test_…` until you go live. |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | no | yes | Optional and currently unused (checkout is Paystack's hosted page). |
| `SMTP_HOST`, `SMTP_PORT` | yes (defaults fine) | no | `smtp.gmail.com`, `465` |
| `SMTP_USER`, `SMTP_PASS` | yes | no | Step 5 |
| `EMAIL_FROM_NAME` | no | no | `Paperyth` |
| `ADMIN_BOOTSTRAP_EMAIL` | yes | no | Your own email. It becomes admin on first sign-in and gets past invite-only. |

`.env.local` is in `.gitignore`. Never commit it.

### 8. First run (local)

1. `npm run dev`, then open http://localhost:3000.
2. Sign in with `ADMIN_BOOTSTRAP_EMAIL` (magic link or Google). That account becomes **admin**.
3. Open http://localhost:3000/admin. The setup wizard appears:
   1. Add a passkey.
   2. Add an authenticator app (scan the QR code with Google Authenticator, 1Password, Authy or similar).
   3. Create **recovery codes**, then download them and keep them offline. They're shown only once.
4. In Admin → AI providers, press **Test call** on each provider. Each should answer "OK". Fix any model ID that fails.
5. Invite-only is **on** by default. Invite people from Admin → Invites, or switch it off in Admin → Settings & flags.
6. Try the main flow: New research → the plan auto-continues → curate → Write synthesis → Listen / Quiz / Share / PDF.
   The first Listen and the first ranking download the on-device models (about 90 MB for the voice and about 25 MB for
   embeddings). The browser caches them after that.

### 9. Deploy on Vercel (Hobby, free)

1. Create an empty GitHub repository, then push the local commits. They are all local right now:
   ```
   git remote add origin https://github.com/<you>/paperyth.git
   git push -u origin main
   ```
2. In Vercel: Add New → Project → import the repo. Framework: Next.js. Keep the default build command
   (`npm run build`). Node 22.
3. Project → Settings → Environment Variables: add **every** variable from step 7 (Production, and Preview if you
   want previews to work). Set `NEXT_PUBLIC_APP_URL=https://<your-app>.vercel.app`. `NEXT_PUBLIC_*` values are built
   into the bundle, so **redeploy** after changing them.
4. After the first deploy, update these four places with the real URL:
   - Supabase Site URL, and its Redirect URLs (step 3.5).
   - Google OAuth origins (step 4.3).
   - The passkey relying party ID and origins (step 3.9).
   - The GitHub `APP_URL` secret (step 10).
5. Limits to know:
   - Vercel Hobby request bodies max out at about 4.5 MB. Voice uploads are capped at 4 MB for that reason.
   - Every API route is a short step; the browser runs the pipeline.
6. **Important before charging money:** Vercel Hobby is for non-commercial use. Turning payments on makes the app
   commercial, and Vercel's terms then expect a paid plan (Pro) or a different free host. That's a budget decision for
   you, so it isn't done here.

### 10. GitHub Actions secrets

Repo → Settings → Secrets and variables → Actions → New repository secret:

| Secret | Value |
|---|---|
| `APP_URL` | `https://<your-app>.vercel.app` (no trailing slash) |
| `KEEPALIVE_SECRET` | Same value as in Vercel |

Workflows that use them:
- **CI** (`ci.yml`, every push and PR): typecheck, lint, unit tests, then a build plus the public Playwright suite.
  It needs no secrets.
- **Keep Supabase awake** (`keepalive.yml`, every 3 days): pings `/api/health` with the secret.
- **Billing sweep** (`billing-sweep.yml`, daily): `POST /api/billing/sweep` moves lapsed paid plans back to Free. It's
  harmless while payments are off.

You can run any of them by hand from the Actions tab (workflow_dispatch). On a private repo, GitHub's free tier gives
2,000 Action minutes a month, which is plenty for this.

### 11. RLS and security smoke test (do this once after deploy)

1. In SQL Editor, `select tablename from pg_tables where schemaname='public' and not rowsecurity;` should return 0 rows.
2. Use two accounts. In a private window, sign in as user B (invite them first):
   - Open user A's research URL (`/research/<A's id>`). B gets a 404 / "not found".
   - `/api/research/<A's id>` returns 404 for B.
   - B's Library doesn't show A's research, and B's Knowledge map doesn't show A's papers.
3. Publish one of A's syntheses (Share → Make public). Open `/r/<slug>` signed out: it loads. Make it private again:
   it returns 404.
4. As B, open `/admin`: 404. As admin on a new device without your second factor: the verify screen appears and no
   admin data loads.
5. Check that the service key never reaches the browser. After a local build, run in Git Bash:
   `grep -rl "$(grep SUPABASE_SERVICE_ROLE_KEY .env.local | cut -d= -f2)" .next/static && echo LEAK || echo ok`.
   It must print `ok`.
6. In Admin → Audit log, every admin change you made shows up.

### 12. Paystack (built and switched off; only when you decide to charge)

1. Create a Paystack account. There's no monthly fee; it charges per successful transaction. Stay in **Test mode**.
2. Settings → API Keys & Webhooks:
   - Test Secret Key `sk_test_…` → `PAYSTACK_SECRET_KEY`, in Vercel (server only) and `.env.local`.
   - Test Webhook URL: `https://<your-app>.vercel.app/api/billing/webhook/paystack`. Admin → Payments shows this URL too.
   - The callback URL needs no dashboard setting. The app sends `/settings/billing/callback` with each checkout.
3. Products → Plans → create, for example, "Pro monthly" (amount, interval Monthly, currency NGN) and copy its plan
   code `PLN_…`.
4. In Paperyth, Admin → Plans & pricing:
   - Create a plan (for example `pro`) and set its entitlements.
   - Mark it public.
   - Add a price with gateway `paystack`, the same amount and currency, interval `month`, and paste the `PLN_…` code.
5. Admin → Payments → turn the **master switch** on. `/pricing` and Settings → Billing appear.
6. Test with Paystack's test card: `4084 0840 8408 4081`, CVV `408`, any future expiry, PIN `0000`, OTP `123456`. You
   return to the callback page, then Settings → Billing shows the plan, and Admin → Payments shows the events.
7. Going live:
   - Complete Paystack's business verification.
   - Swap to `sk_live_…` and set the **Live** webhook URL.
   - Recreate the plans in live mode and update the price codes.
   - Settle the Vercel commercial-use point in step 9.6.
8. While the switch is off, pricing, checkout and billing pages are 404. Webhooks keep working so that no payment
   already made is ever lost.

### 13. Optional

- **Signed-in Playwright run:**
  1. `npx playwright codegen --save-storage=e2e/.auth/user.json http://localhost:3000/sign-in`
  2. Sign in, then close the window.
  3. Run `E2E_STORAGE_STATE=e2e/.auth/user.json npm run test:e2e`. This uses one research from today's allowance.
     `e2e/.auth/` is git-ignored.
- **Icons:** edit `scripts/make-icons.mjs` and run `node scripts/make-icons.mjs` to restyle the app icon.
- **Custom domain later:**
  - Add it in Vercel.
  - Update `NEXT_PUBLIC_APP_URL`, the Supabase URLs, the Google origins, the passkey RP ID, the GitHub `APP_URL` and
    the Paystack webhook.
  - Users re-register their passkeys.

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

### M12 — Payments, built and switched off (2026-12-18)
- `src/lib/payments/`: `PaymentGateway` interface, registry (`index.ts`, gateways need their key and a place in the
  `active_gateways` setting), Paystack adapter (`paystack.ts`: Transaction Initialize with the plan code, Verify,
  HMAC-SHA512 `x-paystack-signature` check with a constant-time compare, cancel via fetch email token → disable, manage link),
  pure lifecycle rules (`lifecycle.ts`), and the billing service (`service.ts`).
- Routes: `GET /api/billing` (your plan, subscription, payments), `GET /api/billing/plans`, `POST /api/billing/checkout`,
  `POST /api/billing/verify` (callback page), `POST /api/billing/cancel`, `POST /api/billing/portal`,
  `POST /api/billing/webhook/[gateway]`, `POST /api/billing/sweep` (needs `x-keepalive-secret`).
- `payments_enabled = false` (default): pricing, plans, checkout and the billing page all return 404, and no Billing tab or
  upgrade links show. **Webhooks, verify, cancel and portal still work** so that a payment already made, or a
  subscription that's already running, is never lost if the switch is turned off later.
- Webhooks: signature first (401 otherwise), then the event is stored in `billing_events`, unique by
  (gateway, event id). A repeat gets `200 {duplicate:true}`; only a previously *failed* event is retried. Paystack has
  no event id, so we derive one: `type:reference|invoice_code|subscription_code`.
- Lifecycle: `charge.success` → payment recorded (idempotent by reference), plan active now (upgrades are immediate),
  receipt email + notification. `subscription.create` links the Paystack subscription code. `invoice.payment_failed` →
  past_due (plan kept for `grace_days`, default 3). `subscription.not_renew`/`disable` → plan kept until period end.
  Then back to Free with the user's admin overrides kept. Two layers enforce it: `getEntitlements` treats a lapsed plan as
  Free immediately, and the daily **Billing sweep** GitHub Action (`.github/workflows/billing-sweep.yml`) rewrites the rows.
- UI: `/pricing` (public, monthly/yearly toggle, plan features from entitlements), `/settings/billing` (plan,
  renewal/end date, overdue notice, update card, cancel, payment history), `/settings/billing/callback`. Limit
  messages show "See plans" only while payments are on. Admin → Payments shows the webhook URL.
- Tests: `tests/billing.test.ts` (27) with saved Paystack test-mode payloads in `tests/fixtures/paystack/`.

How to check (Paystack **test** keys only):
1. Admin → Plans: create a `pro` plan (public, entitlements), add a price (paystack, NGN, month) and paste the Paystack
   test plan code (`PLN_…`, made in Paystack dashboard → Products → Plans).
2. Admin → Payments: turn the switch on. Visit `/pricing`, choose Pro, pay with Paystack's test card
   `4084 0840 8408 4081`, CVV `408`, any future expiry, PIN `0000`, OTP `123456`.
3. You land on `/settings/billing/callback` → "You're all set". Settings → Billing shows Pro and the payment.
4. Turn the switch off → `/pricing` and `/settings/billing` are 404 and the Billing tab disappears.

### M13 — Polish (2026-12-18)
- PWA: `src/app/manifest.ts` (served at `/manifest.webmanifest`, standalone, shortcuts), icons in `public/icons/`
  (made by `node scripts/make-icons.mjs`: 192, 512, maskable 512, apple-touch, favicon, SVG).
- `public/sw.js` (registered in production only):
  - Precaches `/offline` and the icons.
  - Pages: network first, falling back to the last copy you opened, then `/offline`.
  - Your research/synthesis/paper/library/quiz/audio API reads: network first with an offline copy, so an opened synthesis
    reads offline.
  - Build files: cache first.
  - Saved recordings: cached by path (signed tokens ignored).
  - Never caches auth, admin, billing, STT, `me` or waitlist, nor redirects.
  - Sign-out sends `Clear-Site-Data: "cache"`, which wipes the offline copies on that device.
- `/offline`, `not-found`, `error`, `global-error` and a loading skeleton for signed-in pages.
- Settings → Usage: meters for every counter against your limits, with reset times; saved-audio storage meter; today's AI
  calls per provider; a "See plans" link only while payments are on.
- Accessibility:
  - A "Skip to content" link is the first tab stop on every page, and every page has a `#main` landmark.
  - Meters use `role="meter"`.
  - Pricing radios are labelled.
- Optional semantic search:
  - With `flag_semantic_search` on, the library search also shows "close in meaning" papers.
  - The query is embedded on the device with the same model used for ranking, then matched with pgvector
    (`match_my_papers`, owner-scoped).
  - No AI quota is used.
- Upgrade prompts: limit errors offer "See plans" (toast action / link) only while payments are on.
- Tests: `tests/polish.test.ts` (semantic route, manifest + icons exist, SW never caches private APIs, sign-out cache
  wipe). Playwright: `e2e/public.spec.ts` (home, skip link, offline, manifest/icons/SW, pricing 404, webhook refuses
  unsigned calls; the signed-out redirect/401/404/admin checks run once Supabase keys are set) and
  `e2e/happy-path.spec.ts` (idea → cited synthesis → library, usage, security; runs with a saved signed-in session, see
  the file header). CI now also builds and runs the public e2e suite.
- Verified locally: typecheck, lint, 215 unit/route tests, webpack production build, 12 public e2e checks passed (10
  skipped until Supabase keys exist).

### 2026-12-28 — UX feedback after the first real run

- **Voice meter:** a small equalizer (`src/features/voice/voice-meter.tsx`) moves with the mic level while dictating.
  On Android, where a second mic capture can stop speech recognition, it shows an idle wave instead.
- **Busy buttons:** `src/components/busy-label.tsx` is a spinner with a short changing word. It's used on
  "Find papers" (Starting → Reading your idea → Opening your workspace) and "Write synthesis" (Locking in your
  papers → Preparing the notes → Starting the draft). While the pipeline runs, the writing screen shows the current
  activity with a spinner.
- **Progress bar:** counts partly-done steps (`src/features/research/progress.ts`), so it moves as papers are read
  instead of sitting at 0% until all notes are done.
- **"Free AI quota used up" was misleading.** It meant every shared free model was busy at once, not the user's own
  allowance. It now reads "Free AI models busy — resumes at HH:MM (countdown)", explains this, and has a "Try now"
  button. A busy pause no longer shows "Resume writing" (which looked as if the job had stopped).
- **Usage page:** "AI attempts today" explains that one request can try several models, so tries > requests.
- **Router:** a provider that answers 401/403 (bad key or blocked network) is skipped for 15 minutes (all its
  models) instead of being retried on every call, and this doesn't trigger a quota pause.
- **Thinking models:** free reasoning models (e.g. Nemotron on OpenRouter) could spend the whole `max_tokens`
  thinking and return nothing ("empty completion"). The OpenAI-compatible adapter now retries those once with
  reasoning off, then (for models where reasoning is mandatory) with low effort and 4× the budget. Groq retries
  with `reasoning_effort: low`.
- Found while debugging: Groq returned `403 Access denied. Please check your network settings` to every call from
  the dev machine's network (also to plain curl). That is Groq blocking the connection/IP, not the code.

### 2026-12-28 — Why writing was slow, and fixes

- Daily caps counted *failed* attempts: Gemini reached its 20/day cap after 12 "high demand" errors and was then
  skipped all day. The daily count now only includes answered requests, per model for Gemini/Groq (their free
  limits are per model) and per account for OpenRouter (50 free requests/day across all its free models).
- A model that is overloaded (5xx), times out or answers nothing is skipped for 60 s, so the next paper doesn't
  wait on it again.
- `GEMINI_MODEL` / `GROQ_MODEL` take a comma-separated list (e.g. `gemini-3.5-flash,gemini-3.5-flash-lite`).
- The notes step writes its 2 papers per call in parallel.
- Usage is now logged under the configured model ID (the one limits are counted by), not the served version.

### 2026-12-28 — No double actions; faster read-aloud and pipeline

- **Every button guards itself** (`src/components/ui/button-client.tsx`): when its onClick returns a promise, it is
  disabled with a spinner until it settles, and extra clicks (even two in the same frame) are ignored. `pending` and
  `busyContent` props cover forms and custom busy labels. Forms use `useAction` (`src/lib/browser/use-action.ts`).
  `button.tsx` stays server-safe (re-exports the client Button and `buttonVariants`).
- **Server-side, the same action can't happen twice:**
  - Invites: one open invite per email (migration `0002_reliability.sql`, `src/lib/admin/invites.ts`). A repeat within
    10 minutes sends nothing; later it re-sends the same code as a reminder. The waitlist invite uses the same path.
  - New research: the same idea within 60 s returns the first research and uses no second credit.
  - Checkout: an unpaid checkout for the same price is reused for 30 minutes, so two clicks or two tabs lead to one
    Paystack payment.
  - Plan change: the old subscription is disabled at Paystack when the new one starts (it would otherwise keep
    renewing and charge twice). A refusal is stored in `subscriptions.last_error`.
  - Already safe before: charges (idempotent by reference), webhooks (by event id), "already on this plan".
- **Read aloud:** speech runs in a pool of up to 3 WASM workers (by cores/memory; 1–2 on phones), generating
  sentences in parallel; the first clip is short so sound starts sooner. The 326 MB WebGPU model is only used on a
  fast connection, otherwise the 92 MB one. Download progress is one figure ("41 of 92 MB"), and the MP3 export says
  "Preparing your MP3 · 34% · about 2 min left" instead of "Generating 1/2xx".
- **Pipeline:** notes are read 3 at a time per call. Each model gets a timeout sized to its answer (20–45 s) and every
  call has a 50 s budget, so a chain of slow models can't overrun the 60 s route limit (the browser retries).
  Sections stay sequential on purpose: each one is written from the previous section's summary.
- Verified in Chromium against a production build: a double click on "Email me a sign-in link" sent one request.
- Note: `npm run build:webpack` (local, low memory) doesn't run Tailwind (Next uses its Turbopack plugin); pages look
  unstyled there. `npm run build` / Vercel use Turbopack and are styled.

### 2026-12-28 — Any field, full text, home and landing, plan limits in the UI, fixes

- **Any field, not only art** (Francis's decision). The plan and outline prompts now detect the field from the idea
  (`docs/PROMPTS.md`). Copy no longer says "art scholarship".
- **Full text, on the server** (Francis's decision; an exception to "PDF parsing on the device"):
  - Why most papers were "abstract only": CORE changed its API (`_exists_:fullText` now errors, search no longer
    returns text, downloads answer 403 to servers), so nothing was ever marked full text.
  - Now: discovery also runs an open-access-only search, and before a paper's note is written,
    `src/lib/research/fulltext.ts` downloads its open-access PDF (OpenAlex `best_oa_location`; 15 MB, 12 s, only
    public http(s) hosts) and extracts the text with `unpdf`. Done once per paper (shared cache); a failed attempt
    is retried after 7 days (`papers.fulltext_tried_at`, migration `0003_fulltext.sql`). The research's "abstract only"
    marks are updated from what was really read. Ranking prefers papers with a readable PDF.
- **Home** (`/home`): greeting, stats, recent research, review due, shortcuts. The logo, sign-in and the installed
  app open it. **Landing page** (`/`) rewritten for signed-out visitors; signed-in visitors go to `/home`.
- **Admin:** admin link in the mobile header (admins only). `/admin` stays a 404 for everyone else (checked on the
  server: role + second factor). "my access" in the admin header opens your own user page, where you can change
  your own plan and limits (role and suspension stay locked for yourself). A plan given by an admin is active with
  no end date.
- **Plan limits shown, not just enforced:** length options above the plan are shown locked ("Not on your plan") in
  New research and Settings (the server refuses them too); podcast mode, public pages, uploads and cloud audio
  saves are locked when the plan doesn't include them.
- **Confirm dialogs:** one app dialog (`src/components/confirm-dialog.tsx`) replaces every browser `confirm()`;
  every delete/remove/revoke asks first.
- **Validation:** invites need a valid email (or "Create a code only"); price fields show what's wrong; API zod
  errors say which field failed.
- **PDF export crash** ("unsupported number: -1.0182602728687672e+22", any synthesis over ~20 pages): a react-pdf
  bug multiplies an inherited unitless line height again on every page for the repeating footer. Line height now
  sits on the body, not the page. Text the built-in fonts can't draw is cleaned, and if justified layout fails the
  PDF is made again left-aligned. Tests: `tests/pdf-export.test.ts`, `tests/pdf-edge.test.ts`.
- **Public page scrolled sideways on phones:** several citation chips in a row with no space between them formed
  one unbreakable 550 px "word". Chips are now their own boxes with a break point after each. Checked at 412 px:
  page width = screen width.
- **Read aloud "no available backend found … Failed to get GPU adapter":** the worker now asks for a GPU adapter
  before trying WebGPU, and if loading still fails, starts a fresh WASM-only worker.
- **Knowledge map legend** now explains the lines: grey = a research uses a paper / has a tag; thick accent =
  one paper cites another; dotted blue = similar topic (by meaning).
- **Migrations run themselves:** `.github/workflows/migrations.yml` applies new files in `supabase/migrations/` on
  push to main (Supabase CLI, `db push`), after marking the hand-run `0001` as applied. Needs the
  `SUPABASE_DB_URL` secret (Session pooler URI), see `docs/DEPLOY.md` §9.

### 2026-12-28 — Read aloud plays to the end without stopping

- Speech is now generated in the background, in order, all the way to the end while you listen (it used to stay
  only 3–6 sentences ahead), and kept for the session as 16-bit audio (~48 KB a second, capped at an hour ahead),
  so going back or replaying is instant.
- It measures how fast this device makes speech. If that's at least as fast as playback (with a 15% margin), it
  plays at once. If not, it waits once — "buffering so it won't stop · starts in about 40 s" — just long enough
  to then play to the end without pausing (`src/lib/audio/buffering.ts`). "play now anyway" skips the wait. If
  playback does catch up (e.g. after jumping ahead), it re-buffers the same way instead of stop-start.
- Podcast: the next two chapter scripts are requested while the current one is voiced, hiding AI/network delays.
- Generation starts only after the voice model has loaded, so download time doesn't skew the speed measurement.
- Tests: `tests/read-aloud-buffering.test.ts` (the wait formula, and the engine with a fake engine slower than
  playback: one wait, zero stalls).

### 2026-12-29 — Invite codes: used once, and they expire

- **Expiry:** invites carry `expires_at` (migration `0004_invite_expiry.sql`; open invites from before get 14 days
  from the migration). Default 14 days, set in Admin → Settings ("invite codes expire after"). Re-sending an
  invite renews it. Admin → Invites shows "open · expires in N days" or "expired".
- **Truly once:** the invite is claimed with one conditional update (`… where id = ? and used_by is null`) before
  the profile is created, so two sign-ups with the same code at the same moment can't both get in; the loser's
  auth user is removed. If creating the profile fails, the invite is given back.
- Unchanged: a code sent to an email works only for that email; codes are 8 random characters.
- The sign-in page says a refused code may be missing, used or expired.
- If the app runs before 0004 is applied, invites are still created (without expiry) instead of failing.
- Tests: `tests/onboard.test.ts` (expired code, expired email invite, simultaneous use, wrong email).

### 2026-12-29 — Reading presentation and jump-to-highlight

- Typography from current web guidance (Chrome typography guide, Practical Typography, Tufte CSS): ~66 characters
  a line, 1.7 line height, larger text on desktop, `text-wrap: pretty`, automatic hyphenation (`lang="en"`).
  **Justified** on screens ≥ 640 px (with hyphenation, which justified text needs); **left-aligned on phones**,
  where narrow justified lines open gaps. An **Aa** menu lets each reader choose size (S/M/L) and alignment
  (auto / justified / left), saved on the device.
- Section headings get a hairline rule and more space; blockquotes and rules restyled.
- Citation chips use the reading face (about 40% narrower than monospace), lighter colour, so justified lines
  around them stay even. "abs" stays monospace.
- **Contents** that follows your reading position: a sticky rail beside the text on wide screens (public page) /
  above the margin notes (your own page), collapsible at the top on smaller screens. Thin reading-progress bar,
  "~N min read". References with hanging indents; a jumped-to reference is tinted.
- **Highlights:** clicking a highlight's quote in the margin ("show in text") scrolls to that passage and flashes
  it; on phones the notes sheet closes first. If the passage was edited away, it says so.
- Shared code: `src/features/reading/reading-tools.tsx` (client) and `reading-time.ts` (server-safe).

### 2026-12-29 — Public page: author bar, listen and PDF for visitors

- **Author bar:** when the signed-in author opens their own `/r/<slug>`, a bar offers "Open in editor" and
  "Sharing settings" (opens the Share dialog). `GET /api/public/[slug]/owner` answers only `{ mine }` (+ the
  research id, for the owner), `no-store`; RLS limits the query to the caller's own rows. Visitors see nothing.
- **Visitors can listen:** narrator script is built on the server from the public text (no AI) and voiced on the
  visitor's device (same player; first time downloads ~90 MB, noted on the page). The author's podcast version is
  offered only if it's complete and made for this exact text; visitors never trigger AI calls. No MP3 download or
  cloud save for visitors. A published saved MP3 still shows as before.
- **Visitors can download a PDF** in the same academic layout (built in the browser from the public data).
- **Author controls:** Share dialog → "Visitors can: Listen / Download a PDF", both on by default
  (migration `0005_public_extras.sql`: `syntheses.public_listen`, `public_download`; `get_public_synthesis` now
  returns them and the cached podcast script). Before the migration is applied, both count as on.
- Tests in `tests/sharing.test.ts` (defaults, switches, narrator script, podcast version check, owner check).

### 2026-12-29 — Quiz: busy AI handled for you, instant answers

- **Writing a quiz** is split into up to 4 smaller parts (about 7,000 characters of text each), so each AI call is
  shorter and less likely to hit the router's time budget. When the free models are busy, the page waits and
  tries again by itself (up to 8 times, 5–60 s, with a countdown, "Try now" and "Stop") and carries on from the
  questions already written. Nothing is lost: questions written so far are saved, and an unfinished quiz offers
  "Continue writing questions" or "Start with the N ready".
- **Busy failures are free:** `aiForUser` gives the daily AI request back when the router reports every free model
  busy (`QuotaExhaustedError`), so automatic retries don't use up the user's allowance. (`consume_usage` accepts
  a negative amount; no migration.)
- **Instant marking:** multiple-choice and flashcards are marked in the browser from the card's own answer and
  explanation, then saved in the background (2 retries, then a small note). Written or spoken answers that match
  the model answer exactly skip the AI on the server. Open answers are still marked by the AI.
- The misleading "resumes at HH:MM" (it showed the current minute) is replaced by a plain message.
- Tests in `tests/quiz.test.ts` (parts, busy retry continues the same quiz, exact answer without AI, refund).
