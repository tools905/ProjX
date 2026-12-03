# 8. Setup: email, AI and going online

## A. Real emails to students (Gmail)

Sending account: **projxnotification@gmail.com**. No Google Cloud Console needed.

1. Sign in to https://myaccount.google.com as that account.
2. **Security → 2-Step Verification** → turn on.
3. https://myaccount.google.com/apppasswords → name `ProjX` → **Create** → copy the 16-letter password (no spaces).
4. Put it in `server/.env.local` (and in Render later). Never in chat or in the repo:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=projxnotification@gmail.com
   SMTP_PASS=<app password>
   EMAIL_FROM=ProjX <projxnotification@gmail.com>
   EMAIL_FOOTER=Deloitte AI Workshops
   EMAIL_SKIP_DOMAINS=demo.projx.in
   ```
   `EMAIL_SKIP_DOMAINS` stops emails to the demo/test accounts from really being sent (they would bounce and use up Gmail's daily limit).
5. **Sign-in codes.** Supabase hands every code to ProjX through the Send Email hook. ProjX logs it in `/outlook` and, for real addresses, sends it through Gmail within about 2 seconds. Demo addresses (`@demo.projx.in`) are only shown in `/outlook`. In supabase.com → project:
   - Authentication → **Hooks → Send Email**: **on**, type *Postgres*, function `public.send_email_hook`.
   - Authentication → Emails → **SMTP Settings**: **off** (ProjX sends the codes, not Supabase).
   - Authentication → **Rate Limits**: emails per hour → 500.
6. Allow the students' email domain: Supabase → Table editor → `institutions` → `domain_allowlist` → add it (for example `deloitte.com`).

**Where every email goes:** all emails (codes, welcome, receipts, results) are logged in `/outlook` (keep `DEV_OUTBOX_ENABLED=true`). Real addresses also get them by Gmail. Demo addresses never do.

Limits: about 500 emails a day; the first emails may land in spam.

## B. AI (Gemini)

- Key from https://aistudio.google.com/apikey → `GEMINI_API_KEY`.
- Before real student data: Google Cloud Console → the key's project → **Billing** → link a billing account. Same key, paid tier.

## C. Putting it online

**API on Render** (Web Service, region Singapore):
- Build: `corepack enable && pnpm install --frozen-lockfile && pnpm --filter @projx/shared build && pnpm --filter @projx/server build`
- Start: `pnpm --filter @projx/server start`
- Environment: everything in `server/.env.example`, plus `NODE_VERSION=22`, `API_PORT=10000`, `WORKER_IN_PROCESS=true`, `WEB_ORIGIN=<Vercel URL>`, `DEV_OUTBOX_ENABLED=false`.
- Check: `https://<render-url>/v1/health` shows `"ok":true`.
- Use a paid instance for the pilot, so background marking never sleeps.

**Web app on Vercel:**
- Root directory `client`; build `pnpm --filter @projx/shared build && pnpm build`; Node 22.
- Environment: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL=<Render URL>`.

**Connect them:**
- Render `WEB_ORIGIN` = the Vercel URL.
- Supabase → Authentication → URL Configuration: Site URL = the Vercel URL.

**Database:** migrations are run from a laptop: `cd server && pnpm db:deploy`.

## D. Keeping it awake (Render free plan)

Render's free plan puts the API to sleep after 15 minutes without traffic, which also pauses AI marking and emails. Three things keep it awake:

1. **The API pings itself** every 10 minutes (uses `RENDER_EXTERNAL_URL`, which Render sets automatically). Change with `KEEPALIVE_MINUTES`; `0` turns it off.
2. **GitHub Actions** (`.github/workflows/keep-alive.yml`) pings the API and the web app every 10 minutes as a backup. In GitHub → Settings → Secrets and variables → Actions → **Variables**, add `PROJX_API_URL` (the Render URL) and `PROJX_WEB_URL` (the Vercel URL).
3. **The login page wakes the API** as soon as it opens.

A service awake all month uses about 744 of the 750 free Render hours, so keep only one free service. Vercel does not sleep.

## E. Demo accounts

Every demo account (`@demo.projx.in`) signs in with one fixed code, shown on the login page (default **123456**). No email is sent. Real addresses always get a random code by email. API settings: `DEMO_LOGIN_ENABLED` (`false` turns it off), `DEMO_OTP` (the 6-digit code), `DEMO_DOMAINS`. To hide the demo list on the login page, set `NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS=false` on the web app and rebuild.
