# Paperyth — Deploy checklist

Tick each box as you go. Everything here is free except Paystack fees on real payments (section 10, optional).
For more detail on any step, see `docs/PROGRESS.md` → "Manual setup" (the section numbers match the topics).

Keep a private note open while you work: you'll collect keys in one place, then paste them into `.env.local` and Vercel.

---

## 1. Secrets

- [x] Generate `KEEPALIVE_SECRET`:
      `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- [x] Generate `CODE_SECRET` with the same command. Never change it after admins have made recovery codes.

## 2. Supabase

- [x] Create a free project at https://supabase.com. Pick the region nearest your users and save the database password.
- [x] Project Settings → Data API (or the Connect button): copy the Project URL (`https://<ref>.supabase.co`) into `NEXT_PUBLIC_SUPABASE_URL`.
- [x] Project Settings → API Keys: copy the **Publishable key** (`sb_publishable_…`) into `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- [x] Same page, **Secret keys** section: reveal (or create) a secret key (`sb_secret_…`) and copy it into `SUPABASE_SERVICE_ROLE_KEY`. Server only: never put it in a `NEXT_PUBLIC_` variable.
      Older projects can instead use the **Legacy API Keys** tab: `anon` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `service_role` → `SUPABASE_SERVICE_ROLE_KEY`. Don't mix new and legacy keys.
- [x] SQL Editor: paste all of `supabase/migrations/0001_init.sql` and run it.
      If `create extension` fails, enable **vector** under Database → Extensions and run it again.
- [ ] Later migrations (`0002_reliability.sql`, `0003_fulltext.sql`, …) are applied automatically by the **Database migrations** GitHub workflow once its secret is set (section 9). No more pasting SQL.
      Without the workflow: paste each newer file into the SQL Editor once, in number order. They are written to be safe to run more than once.
- [x] Table Editor lists `profiles`, `collections`, `syntheses`, `papers` and the other tables.
- [x] Storage has an `audio` bucket that is **not** public.
- [x] SQL Editor: `select tablename from pg_tables where schemaname='public' and not rowsecurity;` returns **0 rows**.
- [x] Auth → URL Configuration → Redirect URLs: add `http://localhost:3000/auth/callback`.
- [x] Auth → Providers → Email is enabled (this gives magic-link sign-in).
- [x] Auth → Multi-Factor: enable **TOTP** (enroll and verify).
- [x] Auth → Multi-Factor: enable **WebAuthn / passkeys**, if your dashboard offers it.
- [x] Passkey sign-in (beta), if offered:
  - [x] Set the relying party ID to `localhost` for now.
  - [x] Add `http://localhost:3000` as an allowed origin.

## 3. Google sign-in

- [x] https://console.cloud.google.com: create a project called "Paperyth".
- [x] OAuth consent screen:
  - [x] User type External, app name "Paperyth", support email filled in.
  - [x] Default scopes only (`openid`, `email`, `profile`).
- [x] Publish the consent screen ("In production") so anyone can sign in.
- [x] Credentials → Create OAuth client ID → Web application.
- [x] Authorized JavaScript origins: `http://localhost:3000`.
- [x] Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`, copied exactly from Supabase's Google provider page.
- [x] Paste the Client ID and Client Secret into **Supabase** → Auth → Providers → Google, then enable it. These are not app env vars.

## 4. Email (Gmail)

- [x] Create a dedicated Gmail account for the app.
- [x] Turn on 2-Step Verification for it.
- [x] Create an App Password at https://myaccount.google.com/apppasswords and copy the 16 characters without spaces.
- [x] Put the address in `SMTP_USER` and the App Password in `SMTP_PASS`.
- [x] Supabase → Auth → SMTP Settings: enable custom SMTP.
  - [x] Host `smtp.gmail.com`, port `465`.
  - [x] Username and password: the Gmail address and the App Password.
  - [x] Sender email: the Gmail address. Sender name: `Paperyth`.
- [x] Supabase → Auth → Rate Limits: raise emails per hour (for example to 30).

## 5. Paper sources and AI keys

- [x] `OPENALEX_API_KEY`: from your account settings at https://openalex.org.
- [x] `CORE_API_KEY`: register at https://core.ac.uk/services/api (the key comes by email).
- [x] `GROQ_API_KEY` from https://console.groq.com.
- [x] `GROQ_MODEL`: copy the ID of a current large chat model from the Groq Models page.
- [x] `GROQ_WHISPER_MODEL`: check that `whisper-large-v3-turbo` is still listed.
- [x] `GEMINI_API_KEY` from https://aistudio.google.com.
- [x] `GEMINI_MODEL`: the ID of a current free-tier Flash model.
- [x] `OPENROUTER_API_KEY` from https://openrouter.ai.
- [x] `OPENROUTER_MODELS`: comma-separated IDs that end in `:free`, best first.
- [x] Leave `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `PAYSTACK_SECRET_KEY` and `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` empty for now.

## 6. Local run

- [x] Copy `.env.example` to `.env.local` and fill in every value from sections 1–5.
- [x] Also set:
  - [x] `NEXT_PUBLIC_APP_URL=http://localhost:3000`
  - [x] `ADMIN_BOOTSTRAP_EMAIL=` your own email
- [x] `npm ci`, then `npm run dev`, then open http://localhost:3000.
- [x] Sign in with your `ADMIN_BOOTSTRAP_EMAIL` (magic link arrives, Google works).
- [x] Open `/admin` and finish the setup wizard:
  - [ ] Add a passkey.
  - [ ] Add an authenticator app.
  - [ ] Create recovery codes, then download them and store them offline.
- [ ] Admin → AI providers: **Test call** on each provider answers OK. Fix any model ID that fails.
- [ ] Run one research end to end: New research → curate → Write synthesis → Listen → Quiz → Share → PDF.

## 7. Vercel

- [ ] https://vercel.com → Add New → Project → import `Anthopol/Paperyth`. Framework Next.js, default build command.
- [ ] Settings → Environment Variables: add **every** variable from `.env.local` for Production.
- [ ] In Vercel, set `NEXT_PUBLIC_APP_URL=https://<your-app>.vercel.app` (no trailing slash).
- [ ] Deploy, then confirm the site loads at `https://<your-app>.vercel.app`.
- [ ] If you changed any `NEXT_PUBLIC_*` value after the first deploy: **Redeploy**.

## 8. Point everything at the live URL

- [ ] Supabase → Auth → URL Configuration:
  - [ ] Site URL: `https://<your-app>.vercel.app`
  - [ ] Add `https://<your-app>.vercel.app/auth/callback` to Redirect URLs.
- [ ] Google OAuth client: add `https://<your-app>.vercel.app` to the JavaScript origins.
- [ ] Passkeys (if used):
  - [ ] Set the relying party ID to `<your-app>.vercel.app`.
  - [ ] Add the origin `https://<your-app>.vercel.app`.
- [ ] If passkey sign-in isn't available in Supabase: Admin → Settings & flags → switch **Passkey sign-in** off.
- [ ] On the live site: sign in, open `/admin`, and verify with your second factor.

## 9. GitHub Actions

- [ ] Repo → Settings → Secrets and variables → Actions → add `APP_URL` = `https://<your-app>.vercel.app`.
- [ ] Add `KEEPALIVE_SECRET` with the same value as in Vercel.
- [ ] Actions tab → **Keep Supabase awake** → Run workflow → it succeeds.
- [ ] Actions tab → **Billing sweep** → Run workflow → it succeeds.
- [ ] The **CI** workflow on the latest push is green.
- [ ] Database migrations:
  - [ ] Supabase → **Connect** → **Session pooler** → copy the URI (`postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-…pooler.supabase.com:5432/postgres`). Put your database password in it; if the password has symbols like `@ # / ?`, reset it to letters and digits or URL-encode them.
        Use the **Session pooler**, not "Direct connection": GitHub's runners can't reach the direct host (IPv6 only).
  - [ ] Repo → Settings → Secrets and variables → Actions → add `SUPABASE_DB_URL` with that URI.
  - [ ] Actions tab → **Database migrations** → Run workflow. The first run marks `0001` as already applied (you pasted it by hand) and applies `0002`, `0003`. The log ends with a table where every migration has a Remote column.
  - [ ] From now on, any push to `main` that adds a file in `supabase/migrations/` applies it by itself.

## 10. Security smoke test

- [ ] Invite a second account (Admin → Invites) and sign in with it in a private window.
- [ ] Second account opening your `/research/<id>` gets a 404.
- [ ] Second account opening `/admin` gets a 404.
- [ ] Publish one of your syntheses, then open `/r/<slug>` signed out: it loads.
- [ ] Make it private again: `/r/<slug>` returns 404.
- [ ] Admin → Audit log lists the admin actions you took.
- [ ] Service key isn't in the browser bundle. After a local build, in Git Bash:
      `grep -rl "$(grep SUPABASE_SERVICE_ROLE_KEY .env.local | cut -d= -f2)" .next/static && echo LEAK || echo ok` prints `ok`.

## 11. Payments (optional, later; stays off until you flip it)

Before charging real money: Vercel Hobby is non-commercial. Decide on Vercel Pro or another host first.

- [ ] Create a Paystack account and stay in **Test mode**.
- [ ] Set `PAYSTACK_SECRET_KEY` = `sk_test_…` in Vercel and `.env.local`, then redeploy.
- [ ] Paystack → Settings → API Keys & Webhooks → Test Webhook URL: `https://<your-app>.vercel.app/api/billing/webhook/paystack`.
- [ ] Paystack → Products → Plans: create "Pro monthly" and copy its `PLN_…` code.
- [ ] Admin → Plans & pricing:
  - [ ] Create a `pro` plan, set its entitlements and make it public.
  - [ ] Add a price: gateway `paystack`, same amount and currency, interval `month`, the `PLN_…` code.
- [ ] Admin → Payments: switch payments **on**.
- [ ] `/pricing` → choose Pro → pay with test card `4084 0840 8408 4081`, CVV `408`, any future expiry, PIN `0000`, OTP `123456`.
- [ ] You return to "You're all set", and Settings → Billing shows Pro.
- [ ] Admin → Payments shows the webhook events as processed.
- [ ] Going live:
  - [ ] Finish Paystack business verification.
  - [ ] Switch to `sk_live_…` and set the Live webhook URL.
  - [ ] Recreate the plans in live mode and update the price codes in Admin.

## Done

- [ ] Your app is live at `https://<your-app>.vercel.app`, the admin is protected by 2FA, and the background jobs are running.
