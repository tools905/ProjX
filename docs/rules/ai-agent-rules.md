# AI agent rules

Rules for any AI coding assistant working in this repo. The root `CLAUDE.md` links here.

## Before writing code
1. Read the feature's entry in `docs/prd/` and its build doc in `docs/build/web|mobile/`. Use its feature ID (`F-<AREA>-<nn>`) in branch, commit and PR.
2. Check [business-rules.md](business-rules.md) and [rbac-permissions.md](rbac-permissions.md) for anything the feature touches.
3. Look for existing code in `packages/shared`, `packages/ui`, `server/src/db` before creating new helpers, components or types.

## Structure
- `client` Next.js (App Router) · `apps/mobile` Expo Router · `server` NestJS · `server/src/worker` pg-boss jobs · `packages/shared` Zod schemas, types, domain logic · `packages/ui` design tokens + components · `server/src/db` Prisma schema + migrations.
- Business rules live in `packages/shared` or API services, never only in UI. Clients may mirror a rule for UX but the API enforces it.
- Web and mobile never talk to Gemini, LiveKit secrets or the DB service role directly. Everything goes through `server`.
- Long work (extraction, similarity, citation, scoring, reports, emails) is a pg-boss job in `server/src/worker`, never inside a request.

## Must
- Validate every API input with a Zod schema from `packages/shared`.
- Guard every endpoint with role + resource-scope checks (`@Roles()` + ownership/course scope).
- Write an audit log entry for every mutation of grades, rubrics, policies, rosters, appeals.
- Keep scores hidden from students until `published_at` is set — check this in API queries, not just UI.
- Send only transcript text (never audio) to scoring models.
- Make jobs idempotent (keyed by entity id + version) and safe to retry.
- Put model names, thresholds and limits in config/policy tables, not constants scattered in code.
- Add or update tests with every change; run `pnpm lint typecheck test` before saying work is done.
- Use design tokens from `packages/ui`; no hard-coded colours or spacing.

## Never
- Commit secrets, `.env*`, or real student data. Free-tier Gemini gets dummy data only.
- Disable RLS, RBAC guards, lint rules or tests to make something pass.
- Edit an applied migration; create a new one.
- Let AI output become a final grade without a faculty approve action.
- Add a new dependency without saying why in the PR.
- Invent features outside the PRD; note them in the PR instead.

## When unsure
Stop and ask, or leave a `TODO(F-XXX-nn):` with the question and list it in the PR description.
