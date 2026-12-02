# ProjX — guide for AI assistants

ProjX is a university project-lifecycle platform. Current scope: **internal capstone pilot** (Deloitte AI workshops) — faculty set the source of truth, students submit, AI evaluates each project independently, faculty publish, students raise grievances. Plan: [docs/build/execution/capstone-pilot-plan.md](docs/build/execution/capstone-pilot-plan.md). Viva and accreditation reports come later.

## Stack
Turborepo + pnpm · `client` Next.js · `apps/mobile` Expo (students full, faculty light; admin web-only) · `server` NestJS · `server/src/worker` pg-boss on Supabase Postgres (on Render free it runs inside the API with `WORKER_IN_PROCESS=true`) · `packages/shared` (Zod, types, domain logic) · `packages/ui` · `server/src/db` (Prisma) · Supabase Auth/Storage · Gemini (scoring: Flash + Pro cross-check) · Gemini Live + LiveKit (viva).

## Read first
- Rules for you: [docs/rules/ai-agent-rules.md](docs/rules/ai-agent-rules.md)
- Conventions: [docs/rules/engineering-conventions.md](docs/rules/engineering-conventions.md)
- Domain rules: [docs/rules/business-rules.md](docs/rules/business-rules.md) · Permissions: [docs/rules/rbac-permissions.md](docs/rules/rbac-permissions.md)
- Plan & milestones (M0–M8): [docs/planning/](docs/planning/)
- Source documents: [docs/documents/](docs/documents/) · Also `docs/prd/`, `docs/architecture/`, `docs/build/`, `docs/design/`

## Non-negotiables
1. AI marks each project only against the faculty's frozen source of truth (the "How you'll judge it" answers, versioned). Faculty publish a batch's results; after that they review grieved and flagged ("Check") cases, and upheld grievances become clarifications in a new source-of-truth version. Faculty changes always win over the AI.
2. Students see no scores before faculty publish — enforce in the API.
3. Score from transcript text only; two-model cross-check, >1 point diff on any rubric criterion → red, else mean (BR-24).
4. Every endpoint: Zod validation + role and scope guard. Every grade/rubric/policy mutation: audit log.
5. Heavy work runs as pg-boss jobs, idempotent and retry-safe.
6. No secrets or real student data in the repo or on free-tier Gemini.
7. Use feature IDs (`F-<AREA>-<nn>`) in branches, commits, PRs. Run `pnpm lint typecheck test` before finishing.
