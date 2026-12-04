# ProjX Build Docs

This folder turns the PRD and planning docs into work that can be built. Every feature is described end to end, split by **milestone**, with one file per milestone for each part of the system.

| Folder | What it covers |
|---|---|
| [backend/](backend/) | API (NestJS), worker (pg-boss), database (Prisma on Supabase Postgres), storage and AI. Shared by web and mobile. |
| [web/](web/) | Next.js App Router web app for all roles (Admin, Faculty, TA, Student) |
| [mobile/](mobile/) | Expo React Native app: Student has every feature, Faculty gets a lighter version, Admin is not on mobile |

## How to use these docs

1. Pick a milestone (M0 to M8). These build docs cover only the Phase 1 MVP.
2. Build the **backend** file for that milestone first. Web and mobile both use its contracts.
3. Build **web** and **mobile** for the same milestone. They can run in parallel once the API contracts are merged.
4. Each task has an ID (`M3-WEB-04`, `M3-MOB-02`, `M3-BE-07`). Put the ID in the branch name, the commit and the PR title, for example `feat(M3-BE-07): submission receipt hash`.
5. Each feature lists its **feature ID** (`F-SUB-02`) so it can be traced back to the PRD.

## Milestones (Phase 1, Assessment Studio)

| ID | Name | Main result |
|---|---|---|
| M0 | Foundation | Monorepo, CI, auth, RBAC, design system, deploy pipeline |
| M1 | Programme setup | POs/PSOs, terms, courses, sections, CSV roster import, policies |
| M2 | Assessment builder & rubric | Assessments, CO-mapped rubric, templates, viva config |
| M3 | Teams & submission | Teams, module tagging, uploads/repo links, receipts |
| M4 | Integrity engine | Similarity (batch, code, web), citation verification, authorship |
| M5 | AI viva | Consent, mic check, warm-up, live voice viva, transcript, reconnect |
| M6 | Scorecard & grading queue | Dual-model scoring, evidence, proof clips, queue, approve, bulk approve |
| M7 | Results, appeals, reports, notifications | Publish, feedback, appeals, NAAC/NBA/CO-PO, LMS export, email |
| M8 | Hardening & pilot | Security, performance, a11y, observability, pilot runbook |

Phases 2 and 3 are future work and get specs and build docs after the Phase 1 pilot.

## Repo layout

```
server/       NestJS REST API (Render). Everything DB-related lives here:
  src/db/     Prisma schema, migrate + seed scripts
  prisma/    generated migrations
  sql/        hand-written SQL (Supabase hooks, RLS)
  src/worker/ pg-boss handlers (runs in-process on Render free: WORKER_IN_PROCESS=true)
client/       Next.js 15 App Router web app (Vercel)
mobile/       Expo SDK (expo-router), EAS Build (added later)
packages/
  shared/     zod schemas, DTO types, enums, permission matrix, constants (used by server + client)
```

## Dev setup

Prerequisites: Node 20 LTS, pnpm 9, Supabase CLI, Docker (for local Supabase), Expo Go or a dev client, and a Gemini API key.

```bash
pnpm install
supabase start                    # local Postgres + Storage + Auth
pnpm --filter db migrate          # apply Prisma migrations
pnpm --filter db seed             # dummy programme, courses, 150 students, rubrics, 30 submissions
pnpm dev                          # turbo: web :3000, api :4000, worker
pnpm --filter mobile start        # Expo; set EXPO_PUBLIC_API_URL to your LAN IP
```

Useful scripts: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` (Playwright web), `pnpm --filter mobile test` (Jest + RNTL), `pnpm --filter db generate` (new migration).

## Environment variables

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | api, worker, db | Supabase pooled connection (pgbouncer) |
| `DIRECT_DATABASE_URL` | db, worker | Direct connection for migrations and pg-boss LISTEN |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | web, mobile | Client auth only |
| `SUPABASE_SERVICE_ROLE_KEY` | api, worker | Server only. Never ship to clients |
| `SUPABASE_JWT_SECRET` | api | Verify access tokens |
| `STORAGE_BUCKET_SUBMISSIONS`, `STORAGE_BUCKET_VIVA` | api, worker | Private buckets |
| `GEMINI_API_KEY` | api, worker | Free tier in MVP. Dummy data only |
| `GEMINI_MODEL_FLASH` / `GEMINI_MODEL_PRO` / `GEMINI_MODEL_LIVE` | worker, api | e.g. `gemini-3.5-flash`, `gemini-3.1-pro` |
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | api, worker (agent) | Viva rooms |
| `GOOGLE_OAUTH_CLIENT_ID` / `_SECRET` | Supabase Auth | Google sign-in |
| `AZURE_AD_CLIENT_ID` / `_SECRET` / `_TENANT` | Supabase Auth | Microsoft sign-in |
| `GMAIL_SERVICE_ACCOUNT_JSON`, `GMAIL_SENDER` | worker | Email via Gmail API (domain-wide delegation) |
| `GITHUB_APP_ID` / `GITHUB_PRIVATE_KEY` | worker | Repo history for authorship |
| `CROSSREF_MAILTO` | worker | Polite pool header (generic team inbox) |
| `EXPO_ACCESS_TOKEN` | worker | Expo push |
| `ENCRYPTION_KEY` | api, worker | AES-256-GCM for PII fields |
| `SENTRY_DSN` | all | Error tracking |
| `NEXT_PUBLIC_API_URL`, `EXPO_PUBLIC_API_URL` | web, mobile | API base URL |

Keep secrets in Vercel, Render and EAS secrets. `.env.example` lists every key with no values.

## Shared conventions

- **API**: REST under `/v1`, JSON, zod DTOs from `packages/shared` used by API, web and mobile. Errors are `{ code, message, details? }`. List endpoints use cursor pagination (`?cursor=&limit=`).
- **Auth**: Supabase JWT in `Authorization: Bearer`. The API resolves the user's `memberships` (role + programme/course scope) on every request. `X-Active-Role` header for role switch.
- **Long work** always goes through pg-boss. The API returns `202 { jobId }` and clients poll `GET /v1/jobs/:id` or listen on Supabase Realtime.
- **Audit**: every state-changing request writes `audit_log` (actor, action, entity, before/after hash, ip, ua).
- **Hidden-until-publish**: student-facing endpoints never return scores before `grades_published_at`.

## Definition of Done (every task)

- [ ] The code follows `docs/rules/` and lint, typecheck and tests pass in CI
- [ ] Unit tests cover business rules. API e2e test for each new endpoint (supertest)
- [ ] Web: Playwright happy path for each new screen. Mobile: RNTL test for each screen and a manual check on iOS and Android
- [ ] Loading, empty, error and permission-denied states are built
- [ ] RBAC checked for every role, including the TA restrictions
- [ ] Audit log entries written for state changes
- [ ] Meets WCAG 2.1 AA (labels, contrast, focus, 44px touch targets on mobile)
- [ ] Every new user-facing string is in i18n files (en first)
- [ ] Every new env var is in `.env.example` and this README
- [ ] Feature flag added if partially shipped. Seed data updated so the feature can be demoed
- [ ] Reviewed and merged. Deployed to the preview environment and checked against the acceptance criteria
