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
