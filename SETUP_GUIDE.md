# Paperyth — What Francis sets up by hand

Everything else (installing packages, scaffolding, migrations, code, tests) is Claude Code's job.

## 1. Accounts and keys → `.env.local`
Copy `.env.example` to `.env.local` and fill it in. Never commit it.

| Service | Keys |
|---|---|
| Supabase (new project `paperyth`) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Groq | `GROQ_API_KEY`, `GROQ_MODEL` (a current free text model ID) |
| Google AI Studio | `GEMINI_API_KEY`, `GEMINI_MODEL` (current Flash model ID) |
| OpenRouter | `OPENROUTER_API_KEY`, `OPENROUTER_MODELS` (2–3 `:free` IDs, comma-separated) |
| OpenAlex | `OPENALEX_API_KEY` |
| CORE | `CORE_API_KEY` |
| Paystack (test mode; can wait until M12) | `PAYSTACK_SECRET_KEY`, `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` |
| You | `ADMIN_BOOTSTRAP_EMAIL` = the email you'll sign in with; `KEEPALIVE_SECRET` = any long random string |

## 2. Google sign-in
1. Google Cloud Console → project "Paperyth" → OAuth consent screen (External, add yourself as a test user) → Credentials → OAuth client ID (Web).
2. Authorized redirect URI = the callback URL shown on Supabase → Authentication → Providers → Google.
3. Paste the Client ID and Secret into that Supabase Google provider and enable it.
4. Supabase → Authentication → URL Configuration: Site URL `http://localhost:3000`, Redirect URLs `http://localhost:3000/**`. Add the Vercel URL later.

## 3. Email sender (no domain needed)
1. Create a **dedicated Gmail account** for the app (e.g. paperyth.app@gmail.com). Don't use your personal one.
2. Turn on **2-Step Verification** on it, then create an **App Password** (Google Account → Security → App passwords).
3. Put it in `.env.local`: `SMTP_USER` = the Gmail address, `SMTP_PASS` = the 16-character app password.
4. Supabase → Authentication → **SMTP Settings** → enable custom SMTP: host `smtp.gmail.com`, port `465`, user/password as above, sender email = that Gmail address, sender name `Paperyth`.
5. Supabase → Authentication → **Rate Limits** → raise "emails sent per hour" (e.g. 60).

Personal Gmail can send about 500 emails a day. That's plenty until you buy a domain, at which point Claude Code adds a Resend adapter and you swap the SMTP settings.

## 4. Repo
Create the private `paperyth` repo on GitHub, link your local folder to it, and copy in the starter files (`CLAUDE.md`, `SETUP_GUIDE.md`, `.env.example`, `.gitignore`, `docs/`).

## 5. Start Claude Code
First message:
> Read CLAUDE.md and every file in docs/. Then give me your plan for **M0 — Foundation** only: files, migrations, tests, and anything I must do by hand. Don't write code until I approve.

Then, for each milestone in a fresh conversation (`/clear`):
> Read CLAUDE.md and docs/PROGRESS.md. Plan **M<n> — <name>** only. Wait for my approval.

## 6. Later, when the time comes
- **After M0:** import the repo on Vercel, add all env vars (set `NEXT_PUBLIC_APP_URL` to the Vercel URL), deploy. Add the Vercel URL to Supabase redirect URLs. Add the GitHub Actions secrets `APP_URL` and `KEEPALIVE_SECRET`.
- **M11 (admin):** have your phone ready for the fingerprint passkey and an authenticator app (backup). Save the recovery codes somewhere safe.
- **M12 (payments):** Paystack test mode → create plans → webhook URL `https://YOUR-APP.vercel.app/api/billing/webhook/paystack` → add prices in Paperyth admin. Before charging real money: Paystack business verification, live keys, move Vercel to Pro (Hobby is non-commercial), then turn on `payments_enabled`.
- **Buying a domain later:** passkeys are tied to the domain, so users re-add them after a move. Google and magic-link sign-in keep working.
