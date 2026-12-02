# 09 Infrastructure and Deployment

## Environments
| Env | Web | API + Worker | DB | Data |
|---|---|---|---|---|
| local | `next dev` | `nest start --watch` | Supabase CLI (Docker) | seed dummy data |
| preview | Vercel preview per PR | none (points to staging API) | staging | dummy |
| staging | Vercel (staging branch) | Render free services | Supabase project `projx-staging` | dummy |
| production (pilot) | Vercel Pro* | Render paid* | Supabase Pro* `projx-prod` (ap-south-1) | real, after go-live checks |

*Production moves to paid plans before any real student data (Vercel Hobby is non-commercial, Render free sleeps, Supabase free pauses).

## Free-tier limits and mitigations (MVP)
| Service | Limit | Mitigation |
|---|---|---|
| Vercel Hobby | non-commercial | staging/demo only |
| Render free web | sleeps after 15 min, ~1 min cold start, 750 h/mo | UptimeRobot ping on `/health` during demo windows. Show a "waking up" state in clients. API and worker run as **one** free service in the MVP (worker runs in-process via `WORKER_IN_PROCESS=true`) |
| Render free background worker | not offered on free | in-process worker flag above; separate worker service on paid |
| Supabase free | 500 MB DB, 1 GB storage, pauses after 7 days idle | weekly keep-alive cron (GitHub Action), compress audio (Opus 24 kbps ≈ 1.5 MB per 8 min), purge test data |
| Gemini free | RPM/RPD limits, data used for training | dummy data only, token-bucket limiter |
| LiveKit Cloud free | 1,000 agent-min/mo | dev/testing only: a 150-student batch × 8 min ≈ 1,200 agent-min exceeds it, so upgrade before the pilot batch |
| Gmail API | daily send limits (~500/day for consumer, 2,000 for Workspace) | batch digests, in-app first |

We do not use Render's free Postgres (it is deleted after 30 days).

## Render blueprint (`infra/render.yaml`)
- `projx-api`: web service, `pnpm --filter api start`, health `/v1/health`
- `projx-worker`: background worker, `pnpm --filter worker start` (paid)
- `projx-agent`: background worker, `pnpm --filter worker start:agent` (paid; in the MVP it runs with the worker, i.e. inside `projx-api` when `WORKER_IN_PROCESS=true`)
- ClamAV runs as a sidecar container next to the worker; uploads are scanned before `submission.extract`.
- Docker image includes ffmpeg (needed for clip extraction).

## CI/CD (GitHub Actions)
| Workflow | Trigger | Steps |
|---|---|---|
| `ci.yml` | PR, push | pnpm install (cache) → turbo lint, typecheck, test (affected) → build → Prisma migration check (`prisma-kit check`) |
| `migrate.yml` | merge to main/staging | `prisma-kit migrate` against the target DB (manual approval for prod) |
| `deploy-api.yml` | merge to main/staging | Render deploy hook (after migrate) |
| Vercel | git integration | preview per PR, prod on main |
| `eas-build.yml` | tag `mobile-v*` or manual | `eas build --profile preview|production` → internal distribution / TestFlight / Play internal; `eas update` for OTA JS fixes on the same runtime version |
| `keepalive.yml` | cron weekly | ping Supabase + API |
| `e2e.yml` | nightly on staging | Playwright (web) critical flows; Maestro (mobile) smoke |

Branching: trunk-based, `main` → prod, `staging` → staging. Feature branches use PR previews.

## Secrets
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (pooler), `DATABASE_DIRECT_URL`, `GEMINI_API_KEY`, `GEMINI_TIER`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `GOOGLE_OAUTH_*`, `GMAIL_SENDER`, `GMAIL_SERVICE_ACCOUNT_JSON`, `GITHUB_TOKEN`, `RECEIPT_HMAC_KEY`, `FIELD_ENCRYPTION_KEY`, `SENTRY_DSN`, `WEB_ORIGIN`. Public client vars use `NEXT_PUBLIC_` / `EXPO_PUBLIC_` prefixes. Only anon keys and URLs go in clients.

## Mobile release
- EAS profiles: `development` (dev client), `preview` (internal APK / ad-hoc), `production`.
- The OTA update channel maps to the environment. A native change bumps `runtimeVersion`.
- Permissions: microphone (viva) and notifications (expo-notifications push for the events in the notification matrix, sent through Expo Push from `notify.send`).
