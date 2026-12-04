# 05 · Testing and QA plan (Phase 1)

## Layers
| Layer | Tool | Scope | Gate |
|---|---|---|---|
| Unit | Vitest (shared, api, worker), Jest (mobile) | Business rules (scoring cross-check, windows, weights, RBAC), parsers | CI, ≥80% on `packages/shared` and domain services |
| Integration | Vitest + Testcontainers Postgres / Supabase local | API endpoints with RBAC, pg-boss jobs, Prisma migrations | CI |
| Contract | Zod schemas in packages/shared | API ↔ web/mobile payloads | Typecheck |
| E2E web | Playwright | Golden path per role (below) | Pre-merge on main |
| E2E mobile | Maestro | Student submit → viva → results; faculty approve | Nightly on EAS build |
| AI eval | Fixture set of 20–30 dummy submissions + scripted viva transcripts | Score agreement vs faculty, cross-check flag rate, citation catch rate | Before M8 sign-off |
| Load | k6 | 150 concurrent uploads, 30 concurrent vivas, worker throughput | M8 |
| Security | OWASP ZAP baseline, dependency audit, RLS/RBAC tests | API + storage | Go-live |
| Accessibility | axe (web), manual screen-reader pass | WCAG 2.1 AA core flows | M8 |

## Golden paths
1. Admin: create term → import CSV (with bad rows) → CO-PO matrix → policies.
2. Faculty: build assessment + rubric → publish → lock teams.
3. Student (team): join team → upload + claims → teammate disputes → receipt.
4. Platform: integrity jobs → viva unlocks.
5. Student: practice viva → real viva with forced 20-s drop → completion (no scores visible).
6. Faculty: queue red-first → edit → approve → bulk approve green → publish.
7. Student: results → appeal → faculty answers / grants retake.
8. Admin: CO-PO and NAAC/NBA reports, LMS CSV, audit export.

## Per-milestone exit tests
Each milestone's exit criteria in [02](02-phase1-milestones.md) becomes an automated test before the milestone closes.

## Must-never-fail checks
- Students never see scores before publish (API + UI tests).
- TA cannot approve/publish.
- Every grade change writes an audit row with actor and before/after.
- Receipt hash matches stored file.
- Free-tier environments contain dummy data only.

## Bug severity
S1 data loss/leak or grading wrong → fix before any release · S2 flow blocked → fix in milestone · S3 workaround exists → backlog · S4 cosmetic.
