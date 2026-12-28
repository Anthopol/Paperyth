# Paperyth — Product Spec

## One line

Give Paperyth a research idea (typed or spoken). It finds real papers, lets you curate them, then writes one long, cited synthesis you can read, edit, annotate, listen to, quiz yourself on, download as a PDF and publish as a blog page.

## Who it's for

Starts as Francis's personal tool for learning art research, old and recent: art history, African art and heritage, contemporary art and the art market, museums, curation and provenance. Later, other people get invited. (Decision 2026-12-28: the app works for any academic field; prompts detect the field from the idea. Art research is where it started, not a limit.) Each user builds their own voice as a researcher. Monetisation comes much later. Users sign in from day one.

## Feel

Techy, nerdy, a deep dive, something a professor would use. Serif reading text, monospace metadata, precise and calm. Not playful, not salesy.

## Core flow

### 1. New research (input screen)
- **Topic or idea**: a text box, or a record button (speech to text). Free-form, e.g. "how Benin bronzes ended up in European museums".
- **Date range** (optional): from year / to year, e.g. 2016–2024.
- **Reading level**: Beginner / Professional. Beginner is friendlier wording and explains terms, but never drops important concepts or depth. Professional uses field language.
- **My question / thesis** (optional): the angle the synthesis should answer.
- **Length**: defaults to Long deep review. Medium and Short are available.
- Art fields are the default focus; broader topics are allowed.

### 2. Discovery (automatic)
- AI turns the idea into a search plan: concepts, academic synonyms, queries, date filter. Shown as editable chips; runs automatically if untouched.
- Searches OpenAlex and CORE, ranks candidates by closeness to the idea, citations and full-text availability, and mixes foundational and recent work.
- Citation snowballing: an older paper cited by several candidates gets added as a cornerstone.
- **Hybrid source rule**: open-access full-text papers first. When there aren't enough within the date range, abstract-only papers fill the gap. Abstract-only papers are always clearly marked, wherever they appear.

### 3. Curate (researcher's choice)
- Shows the proposed set (about 12–20 papers) as cards: title, authors, year, venue, citation count, Full text / Abstract only badge, and a one-line reason why it was picked.
- The researcher can keep or remove any paper, search for more, and **upload their own PDFs** (parsed in the browser; the extracted text is kept private).
- "Write synthesis" starts writing.

### 4. Synthesis (the main deliverable)
- One long paper written from per-paper notes, section by section: title, overview/abstract, thematic sections covering the main debates and findings, where the research disagrees, gaps, a timeline of how thinking changed, conclusion, then references.
- Every claim names its source in the text ("Research by Adeyemi (2019) found…"). Each citation is a link to that paper's page.
- Abstract-only sources show a small badge on the citation and in the references.
- Progress is shown live and saved step by step. If the free AI quota runs out, writing pauses and resumes later; nothing is lost.
- Researcher's **thesis** (if given) shapes the structure.

### 5. Ownership (makes it the researcher's work)
- **Edit**: the synthesis is an editable draft (rich text). The AI original is kept so edits can be compared or reverted.
- **Annotate**: highlight text and add margin notes, typed or spoken.
- **Researcher's commentary**: a section only the researcher writes (their argument, disagreements, what's missing). Shown at the top or bottom of the paper (the owner chooses).
- No "AI-generated" label is shown. Public pages carry a small "Made with Paperyth" footer for branding (the owner can't remove it in v1).

### 6. Paper pages
- One page per cited paper: metadata, a structured brief (main argument, context, method, findings, key terms, why it matters), Read Aloud, a link to the original/PDF, the other papers it links to, and every synthesis that cites it.

### 7. Audio
- Read Aloud on the synthesis and on each paper page.
- The user picks each time: **One narrator** or **Two-host podcast** (two voices discussing the findings).
- Citations are spoken naturally ("according to Adeyemi, writing in 2019").
- Player: play/pause, ±15s, speed, chapter list (one per section), keeps your position. Works on phone and laptop.

### 8. Quiz
- Generated per synthesis. The AI chooses the mix of styles that suits the topic, mostly multiple choice, plus short written answers, flashcards and spoken answers.
- Short written and spoken answers are marked by the AI with a short explanation of what was missed.
- Spaced repetition: missed items come back on later days in a "Review" queue.
- Many questions per synthesis (a bank of about 20–30), served in rounds.

### 9. Library
- **List view**: Explorer-style list of all syntheses with date, title, tags, paper count, visibility, last opened. Sortable, newest first by default.
- **Search**: across titles, synthesis text, tags, notes and paper titles.
- **Tags**: auto-suggested, editable.
- **Knowledge map**: a graph of everything, with syntheses, papers and key concepts connected. It grows as the researcher adds topics. Tap a node to open it.

### 10. Sharing and printing
- Private by default. Toggle to make a synthesis **public** as a blog-style page with its own link, with the commentary, synthesis, linked references and audio player.
- **PDF**: a print-ready, academic-layout preview (title page, sections, references, commentary) with download.
- Uploaded PDF text is never made public; public pages show only metadata for uploaded sources.

## Accounts
- **Sign-in options:** Google, email magic link, and **passkey** (fingerprint, Face ID or Windows Hello). Passkeys use Supabase's passkey support, which is in beta, so they sit behind a feature flag. Users add a passkey from Settings after their first sign-in.
- **Two-factor for regular users:** optional. They can add a passkey or an authenticator app as a second check from Settings.
- **Two-factor for admins:** required before `/admin`. The default is a **passkey**, with an **authenticator app** as backup (both enrolled during admin setup). **Recovery codes** cover a lost phone. An **email code** is a last-resort fallback, off by default (admin setting).
- **Emails** (magic links, invites, admin email codes, billing receipts, notices) are sent through a dedicated Gmail account over SMTP, which works without owning a domain. They're sent via an email adapter, so a proper email service can replace it later when a custom domain is bought.
- Every user's data is private to them (RLS). Paper metadata and generic paper notes are a shared cache to save AI quota.
- Sign-up can be switched between open and invite-only (admin setting). Invite-only is the default while the app is private.

## Plans, limits and payments
- Every user is on a plan. At launch only **Free** exists and payments are switched off.
- Plans define **entitlements**: syntheses per day/month, max length, podcast mode, quiz generations, PDF uploads, cloud audio storage (MB), public pages, and which AI tier the user gets (free models only, or paid models first).
- When a user hits a limit they see a clear message with the reset time. When payments are on, it also shows an "Upgrade" button.
- **Payments (built now, switched off):** a pricing page, checkout, monthly/yearly subscriptions, a billing page (current plan, renewal date, invoices, cancel), plus grace periods for failed renewals and downgrades at period end.
- Paystack is the first gateway (supports Nigeria and cards and transfers in NGN; can also be set up for USD). Other gateways (e.g. Stripe, Flutterwave) can be added later as adapters, and the admin chooses which are active.
- Prices are set per plan per currency in admin, not in code.

## Admin panel (`/admin`)
Only for users with the admin role, after a two-factor check (passkey by default, authenticator app as backup, recovery codes, optional email-code fallback). Branded like the app.
- **Dashboard:** users (total, active today/7 days), syntheses created, AI usage per provider vs free limits, estimated AI cost per day, storage used, revenue (when payments are on).
- **Users:** search, view usage, change plan, set custom limits, suspend/unsuspend, give admin role.
- **Invites:** invite-only toggle, send invites, waitlist.
- **AI providers and models:** enable/disable, priority per task, rate limits, which plans can use each one, free vs paid flag with cost per million tokens, and a "test call" button.
- **Plans and pricing:** create/edit plans, entitlements, prices per currency, gateway plan codes.
- **Payments:** master switch (`payments_enabled`), active gateways, subscriptions list, webhook event log.
- **Settings and feature flags:** defaults (level, length), feature switches (podcast mode, public pages, uploads).
- **Moderation:** list of public pages, unpublish with a reason (the owner is notified in-app).
- **Audit log:** every admin action, with who and when.

## Platforms
- Responsive web app installable as a PWA. Phone and laptop are used equally. Offline reading of saved syntheses and cached audio comes in the polish milestone.

## Out of scope for v1
- Teams/organisation accounts, comments from other users, native app-store apps, non-English UI.
