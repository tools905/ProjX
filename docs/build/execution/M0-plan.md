# M0 Foundation: execution plan (agreed 2 Dec 2026)

Scope today: **web + backend only**. Mobile follows later. Target: M0 → M3 today.
Each feature is built end to end (DB → API → web), then tested in the browser with Playwright. Then we commit to `main` and move to the next feature.

## Decisions (from Q&A with Ananya)

| Topic | Decision |
|---|---|
| Supabase | Hosted project; keys go in a local git-ignored `.env` (template: `.env.example`) |
| Sign-in | Email 6-digit code only (Supabase Auth OTP, `shouldCreateUser: false`). Google/Microsoft later |
| Email delivery | Supabase **Postgres function Send Email Hook** → `email_outbox` table. No real email sent in MVP |
| Dev mailbox | Web page `/outlook` + `GET /v1/dev/outbox`. Open, no login. Enabled only when `DEV_OUTBOX_ENABLED=true` |
| Unknown email | Clear error: "This email isn't registered with ProjX. Contact your programme office." |
| Roles | Programme Admin, Faculty, Student. TA and Institution Admin are left out entirely (added later by migration) |
| Dual role | Prof. R. Menon = Faculty + Programme Admin. The role select shows only for users with 2+ roles |
| Landing pages | Prototype shell plus "Coming in Mx" empty states |
| Shell | Pixel-match the prototype (tokens and classes ported, light-first, dark toggle) |
| PII | Plain names in the MVP (Supabase disk encryption + RLS). Revisit in M8 |
| Infra | Core only. CI, Sentry, Storybook, push tokens, Render, i18n deferred to M8 |
| Stack | Turborepo + pnpm, Next.js 15, NestJS 11, Prisma, Supabase |
| Seed | Prototype people/courses + filler students up to 150. Institution "Demo University", domain `demo.projx.in` |
| Git | Commit per feature on `main` after its Playwright tests pass. No push unless asked |

## Features and order

| # | Feature | Backend | Web | Playwright check |
|---|---|---|---|---|
| 0.1 | Monorepo scaffold | Turborepo, pnpm, `server/` (API + db), `client/` (web), `packages/shared` | Next 15 app boots | `/` renders |
| 0.2 | DB + seed | Prisma schema: `institutions`, `users`, `memberships`, `audit_log`, `email_outbox`; migration; seed | — | — (verified via API) |
| 0.3 | Email hook + outbox | SQL function `public.send_email_hook` inserts into `email_outbox`; `GET /v1/dev/outbox` | `/outlook` inbox (list + read mail) | Request code → mail appears in `/outlook` |
| 0.4 | Sign-in | `SupabaseJwtGuard`, `GET /v1/me` | `/login` (email → code, W-SH-01), session cookie, middleware, sign out, unknown-email error | Each role signs in through `/outlook` and lands on the right page; unknown email shows the error |
| 0.5 | RBAC + role switch | `packages/shared/permissions.ts` + `can()`, `@Can()` guard, `POST /v1/me/active-role`, 403 `FORBIDDEN` | `MeProvider`, `Can`, role-based nav, role select (2+ roles only) | Menon switches Faculty ↔ Admin and the nav changes; a student URL-hacking `/admin` sees the forbidden state |
| 0.6 | Audit log | Global interceptor on non-GET routes, writes a `denied=true` row on 403 | — | Role switch writes an audit row (checked via API) |
| 0.7 | App shell + design system | — | Prototype tokens, fonts, sidebar/bottom nav ≤760px, header (role select, theme toggle, bell placeholder, avatar menu), empty-state landings, cold-start banner | Light/dark toggle persists; mobile width shows the bottom nav; no console errors |

## Done for M0 when
- All Playwright journeys above pass in headed Chromium (via Playwright MCP once enabled; until then the CLI).
- `pnpm typecheck`, `pnpm lint` and unit tests (permission matrix) pass.
- Committed on `main`.

## Needed from Ananya before starting
1. Hosted Supabase project (Mumbai), with values in `.env`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL` (pooled), `DIRECT_DATABASE_URL`.
2. In the Supabase dashboard (I'll give exact steps after migration): Auth → Hooks → Send Email → Postgres function `public.send_email_hook`; Auth → Email OTP length 6.
3. Playwright MCP enabled for this session.
