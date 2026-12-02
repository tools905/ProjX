# M0 Backend: Foundation

**Goal:** a monorepo that deploys, with auth, RBAC, audit, the job queue and a seeded database, so every later milestone can add features.
**Features:** F-AUTH-01 Sign-in (Google/Microsoft), F-AUTH-02 Roles, role switch and RBAC guard, F-AUTH-03 Audit trail, F-AUTH-04 Encryption & sessions (incl. encryption at rest for PII).

## Data model (server/src/db)

| Table | Key columns |
|---|---|
| `institutions` | id, name, domain_allowlist[], settings jsonb |
| `users` | id (= Supabase auth uid), institution_id, email, name_enc, avatar_url, status, last_login_at |
| `memberships` | id, user_id, role enum(`institution_admin`,`programme_admin`,`faculty`,`ta`,`student`), scope_type enum(`institution`,`programme`,`course`), scope_id, created_by |
| `audit_log` | id bigserial, at, actor_id, active_role, action, entity_type, entity_id, before_hash, after jsonb (redacted), ip, user_agent, request_id |
| `jobs_view` | view over `pgboss.job` exposing id, name, state, progress, output for owner |
| `files` | id, bucket, path, sha256, size, mime, uploaded_by, created_at |
| `push_tokens` | user_id, expo_token, platform, last_seen_at |

All tables: `created_at`, `updated_at`, and soft delete `deleted_at` where needed. UUID v7 primary keys. RLS is enabled on every table and denies all by default, because the API uses the service role and enforces RBAC itself. RLS is a second line of defence for Realtime reads.

## API (server)

| Method | Path | Notes |
|---|---|---|
| GET | `/v1/health` | DB + queue ping |
| GET | `/v1/me` | user, memberships, available roles, active role default |
| POST | `/v1/me/active-role` | validate membership, return scoped menu |
| POST | `/v1/me/push-tokens` | register Expo push token |
| GET | `/v1/jobs/:id` | status of a job the caller owns |
| GET | `/v1/files/:id/url` | short-lived signed URL (60s) after an RBAC check |

### Modules
- `AuthModule`: `SupabaseJwtGuard` verifies the JWT, loads the user and memberships into a request-scoped context, and rejects users whose email domain is not in the institution allowlist. On first sign-in it creates the user (JIT provisioning). A student must already be on a roster, otherwise they see a "not enrolled" page.
- `RbacModule`: `@Can('grade.approve', scopeFrom('courseId'))` decorator. The permission matrix lives in `packages/shared/permissions.ts`, a single source used by the API guard and by client UI gating. TA = faculty minus `grade.approve`, `grade.publish` and `assessment.settings`.
- `AuditModule`: global interceptor on non-GET routes writes `audit_log` in the same transaction (via a Prisma interactive transaction in CLS).
- `CryptoModule`: AES-256-GCM helper for `*_enc` columns. The key comes from env, and the key version is prefixed to the ciphertext.
- `QueueModule`: pg-boss client (publish only) shared by the API.
- `StorageModule`: Supabase Storage wrapper, signed upload and download URLs, sha256 check.

## Worker (server/src/worker)
- Bootstraps a NestJS standalone app with pg-boss `work()` registrations and graceful shutdown on SIGTERM.
- Job naming is `<area>.<action>` (e.g. `integrity.similarity`). Defaults are retryLimit 3, retryBackoff true, expireIn 15m.
- A `dead-letter` queue keeps failed jobs, and the API exposes them to admins in M8.
- Heartbeat job `system.heartbeat` every minute writes `worker_heartbeat`. This also keeps Supabase active.

## Infra / CI
- GitHub Actions: install → lint → typecheck → unit → api e2e (Supabase in Docker) → build. Preview deploys on PR: Vercel (web), Render preview (api), EAS Update channel `pr-<n>` (mobile).
- Render: `projx-api` (web service). Render free has no background workers, so in the MVP the worker runs inside `projx-api` with `WORKER_IN_PROCESS=true`; `projx-worker` (background worker) is added on the paid plan. Free plan sleeps, so the web app shows a wake-up state and the health check is pinged by an external cron during pilot hours.
- Sentry in all apps. pino JSON logs with `request_id`.

## Seed
Institution "Demo University", 1 programme (B.Tech CSE), 12 POs + 3 PSOs, 4 courses, 6 faculty, 1 TA, 150 students, 2 rubric templates, users for each role (`admin@demo`, `faculty1@demo`, `student1@demo`) with magic-link login only in dev.

## Tasks
- [ ] M0-BE-01 Turborepo + pnpm workspaces, shared tsconfig/eslint/prettier
- [ ] M0-BE-02 server/src/db: Prisma config, base tables above, first migration, `migrate`/`seed` scripts
- [ ] M0-BE-03 packages/shared: zod base, error codes enum, permission matrix + `can()` helper with unit tests for every role
- [ ] M0-BE-04 NestJS api skeleton, config validation (zod env), pino, helmet, CORS allowlist, rate limit (100 req/min/user)
- [ ] M0-BE-05 SupabaseJwtGuard + JIT user provisioning + domain allowlist
- [ ] M0-BE-06 Memberships + `/v1/me` + active-role switch
- [ ] M0-BE-07 RBAC decorator + guard + scope resolvers (programme, course, assessment, submission)
- [ ] M0-BE-08 Audit interceptor + transaction CLS
- [ ] M0-BE-09 CryptoModule + `name_enc` round-trip tests
- [ ] M0-BE-10 Storage module with signed URL endpoints
- [ ] M0-BE-11 pg-boss setup in api (publish) and worker (consume), `/v1/jobs/:id`
- [ ] M0-BE-12 Push token registration + `PushService` (Expo SDK) stub
- [ ] M0-BE-13 Seed script with realistic dummy data
- [ ] M0-BE-14 CI pipeline + Render blueprint (`render.yaml`) + Sentry

## Tests
- Unit: permission matrix (role × action table test), crypto, JWT guard (expired, wrong issuer, disallowed domain).
- e2e: `/v1/me` per seeded role; TA blocked from approve; audit row written on POST.

## Acceptance criteria
- A seeded user of each role signs in on web and mobile, and `/v1/me` returns the correct roles.
- A user with two roles can switch, and the menu and permissions change without logging out.
- A forbidden action returns 403 `FORBIDDEN` and writes an audit row with `denied=true`.
- A job published from the API is picked up by the worker, and its status is visible through `/v1/jobs/:id`.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- F-AUTH-01: email **6-digit one-time code** (Supabase Auth email OTP) replaces the magic link; university SSO stays the primary button. Unknown emails are rejected (invite-only).
- `access_log` table and a `@LogAccess()` decorator for staff reads of student work (used from M3 on, F-PRIV-03).
