# Engineering conventions

## Tooling
pnpm workspaces + Turborepo · Node 20 LTS · TypeScript strict (`strict`, `noUncheckedIndexedAccess`) · ESLint + Prettier (shared config in `packages/config`) · Husky + lint-staged pre-commit.

## TypeScript
- No `any`; use `unknown` and narrow. No non-null `!` except in tests.
- Types come from Zod: `export type X = z.infer<typeof XSchema>`.
- Prefer pure functions for domain logic; side effects in services.
- Errors: throw typed domain errors (`DomainError` subclasses) in services; NestJS filter maps them to HTTP codes. Never swallow errors.
- Dates: store UTC `timestamptz`; display in user's timezone (default Asia/Kolkata). Use `date-fns`.
- Money/scores: scores as `numeric(5,2)`; no floats in DB comparisons.

## Naming
| Thing | Style | Example |
|---|---|---|
| Files | kebab-case | `grading-queue.service.ts` |
| React components | PascalCase | `EvidenceCard.tsx` |
| Variables/functions | camelCase | `computeSplitScore` |
| Types/classes | PascalCase | `RubricCriterion` |
| Constants | UPPER_SNAKE | `MAX_VIVA_MINUTES` |
| DB tables/columns | snake_case, plural tables | `viva_sessions.started_at` |
| API routes | kebab-case, plural nouns | `POST /v1/assessments/:id/submissions` |
| Jobs | `domain.action` | `integrity.similarity`, `viva.score` |
| Env vars | UPPER_SNAKE with app prefix | `API_GEMINI_KEY`, `NEXT_PUBLIC_API_URL` |

## API
- REST under `/v1`, JSON, cursor pagination (`?cursor=&limit=`), errors as `{ code, message, details }`.
- OpenAPI generated from NestJS; typed client in `packages/shared`.
- Idempotency-Key header on submission and publish endpoints.

## Git
- Trunk-based: `main` is always deployable; short-lived branches.
- Branch: `feat/F-SUB-03-module-claims`, `fix/F-VIVA-05-reconnect`, `chore/ci-cache`.
- Commits: Conventional Commits with scope = app/package: `feat(api): add module claim dispute (F-SUB-04)`.
- Squash-merge; no direct pushes to `main`.

## Pull requests
- Small (< ~400 lines diff where possible), one feature ID.
- Description: what, why, feature ID, screenshots/recording for UI (web + mobile), test notes, migration notes.
- Needs: CI green, 1 approval, no unresolved comments. Preview deploy link attached.

## Testing
- Vitest for TS packages and API; Jest + React Native Testing Library for mobile; Playwright (web E2E); Maestro (mobile E2E).
- Test files next to source: `x.service.spec.ts`. E2E in `client/e2e` (Playwright).
- Every business rule has a unit test; every endpoint has an RBAC test (allowed + denied role).
- No real network calls in unit tests; Gemini/LiveKit behind interfaces with fakes.

## Database & migrations
- Prisma schema in `server/src/db/schema`; `prisma migrate dev` creates SQL migrations, committed and reviewed.
- Forward-only; never edit applied migrations. Destructive changes in two steps (expand → migrate data → contract).
- Every table: `id uuid pk`, `created_at`, `updated_at`, `institution_id` (tenant) where relevant. Soft-delete with `deleted_at` for academic records.
- RLS on in Supabase as defence in depth; API uses scoped queries too.
- Seed scripts in `server/src/db/seed` produce the dummy dataset.

## Frontend
- Web: Server Components by default; client components only for interactivity. TanStack Query for client data. Forms: React Hook Form + Zod.
- Mobile: Expo Router, TanStack Query, SecureStore for tokens, no business logic in screens.
- Accessibility: labels on all controls, keyboard support (web), 44pt touch targets (mobile).

## Observability
Structured JSON logs (pino) with request id; Sentry in all apps; never log PII, transcripts or file contents.
