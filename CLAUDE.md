# ProjX — guide for AI assistants

ProjX is a university project-lifecycle platform. Current scope: **Phase 1 MVP — Assessment Studio** (submission, integrity checks, AI viva, faculty grading, accreditation reports).

## Stack
Turborepo + pnpm · `client` Next.js · `apps/mobile` Expo (students full, faculty light; admin web-only) · `server` NestJS · `server/src/worker` pg-boss on Supabase Postgres (on Render free it runs inside the API with `WORKER_IN_PROCESS=true`) · `packages/shared` (Zod, types, domain logic) · `packages/ui` · `server/src/db` (Prisma) · Supabase Auth/Storage · Gemini (scoring: Flash + Pro cross-check) · Gemini Live + LiveKit (viva).

## Read first
- Rules for you: [docs/rules/ai-agent-rules.md](docs/rules/ai-agent-rules.md)
- Conventions: [docs/rules/engineering-conventions.md](docs/rules/engineering-conventions.md)
- Domain rules: [docs/rules/business-rules.md](docs/rules/business-rules.md) · Permissions: [docs/rules/rbac-permissions.md](docs/rules/rbac-permissions.md)
- Plan & milestones (M0–M8): [docs/planning/](docs/planning/)
- Source documents: [docs/documents/](docs/documents/) · Also `docs/prd/`, `docs/architecture/`, `docs/build/`, `docs/design/`

## Non-negotiables
1. Faculty approve every grade; AI output is a draft.
2. Students see no scores before publish — enforce in the API.
3. Score from transcript text only; two-model cross-check, >1 point diff on any rubric criterion → red, else mean (BR-24).
4. Every endpoint: Zod validation + role and scope guard. Every grade/rubric/policy mutation: audit log.
5. Heavy work runs as pg-boss jobs, idempotent and retry-safe.
6. No secrets or real student data in the repo or on free-tier Gemini.
7. Use feature IDs (`F-<AREA>-<nn>`) in branches, commits, PRs. Run `pnpm lint typecheck test` before finishing.
