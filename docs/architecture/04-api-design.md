# 04 API Design

REST + JSON. Base URL `https://api.<domain>/v1`. Clients are web and mobile. The OpenAPI spec is generated at `/v1/docs` (non-prod only).

## Conventions
- **Versioning**: URI prefix `/v1`. Breaking changes need `/v2`. Additive changes are allowed within v1. Mobile sends `X-App-Version`, and the API can return `426` to force an update.
- **Auth**: `Authorization: Bearer <Supabase JWT>`. The API verifies it with the JWKS, then loads `user` and `user_roles`. The active role comes from the `X-Active-Role` header (role switcher) and must be one the user holds.
- **IDs**: UUID. **Time**: ISO-8601 UTC. **Money**: INR paise integer.
- **Pagination**: cursor-based, `?cursor=&limit=` (max 100), with the response `{ data, nextCursor }`.
- **Idempotency**: `Idempotency-Key` header on POSTs that create submissions, appeals, publishes and bulk approvals. Responses are stored for 24h.
- **Validation**: zod schemas from `packages/shared`. A failure returns 422.

## Error format
```json
{ "error": { "code": "SUBMISSION_DEADLINE_PASSED", "message": "The deadline for this assessment has passed.", "details": {...}, "requestId": "req_..." } }
```
| HTTP | When |
|---|---|
| 400 | malformed |
| 401 | no or invalid token |
| 403 | role or scope denied (`FORBIDDEN_ROLE`, `FORBIDDEN_SCOPE`) |
| 404 | not found or not visible (don't leak existence) |
| 409 | state conflict (`INVALID_STATE_TRANSITION`, `TEAM_LOCKED`) |
| 422 | validation |
| 429 | rate limit |
| 5xx | server |

Error codes are an enum in `shared/errors.ts`.

## Guards
`JwtAuthGuard` → `ActiveRoleGuard` → `@Roles(...)` → `ScopeGuard` (resolves course, programme or assessment from route params and checks `user_roles`, `course_staff` or `enrollments`) → `@NotTA()` for approve, publish and settings. `ThrottlerGuard` limits to 100 req/min per user, and 10/min on auth, uploads and viva-token.

## Resources

### Auth & me
| Method | Path | Roles |
|---|---|---|
| GET | /me | any (profile, roles, scopes) |
| POST | /me/active-role | any |
| GET/PATCH | /me/notification-prefs | any |

### Programme setup (admin)
| Method | Path |
|---|---|
| GET | /programmes/:id/dashboard (progress grid) |
| CRUD | /programmes/:id/outcomes |
| CRUD | /programmes/:id/terms, /terms/:id/courses, /courses/:id/sections |
| POST | /courses/:id/staff |
| POST | /programmes/:id/roster-imports (CSV → job) · GET /roster-imports/:id (validation report) |
| CRUD | /courses/:id/outcomes · PUT /courses/:id/co-po-map · POST /courses/:id/outcomes/approve |
| GET/PUT | /programmes/:id/policies |
| CRUD | /rubric-templates (publish flag) |
| GET | /programmes/:id/integrity-trends |

### Assessments (faculty)
| Method | Path |
|---|---|
| GET | /courses (my courses) · /courses/:id |
| CRUD | /courses/:id/assessments |
| PUT | /assessments/:id/rubric · POST /assessments/:id/rubric/suggest (AI weighted matrix) |
| POST | /assessments/:id/exclusions (upload URL) |
| PUT | /assessments/:id/viva-config · POST /assessments/:id/viva-test (test mode on sample file) |
| POST | /assessments/:id/publish · /close |
| GET | /assessments/:id/tracker · POST /assessments/:id/nudge |

### Teams
| Method | Path |
|---|---|
| GET/POST | /assessments/:id/teams · POST /teams/:id/invites · POST /invites/:id/accept |
| POST | /assessments/:id/teams/import (CSV) · /teams/lock |

### Submissions (student)
| Method | Path |
|---|---|
| GET | /me/assessments · /assessments/:id/brief |
| POST | /assessments/:id/submissions (create draft) → returns upload URLs |
| POST | /submissions/:id/files · /submissions/:id/repo |
| PUT | /submissions/:id/claims |
| POST | /submissions/:id/submit → receipt |
| GET | /submissions/:id (status) · /submissions/:id/receipt (PDF) |
| POST | /claims/:id/review (confirm/dispute) |

### Integrity
GET /submissions/:id/integrity (faculty) · POST /submissions/:id/integrity/rerun

### Viva
| Method | Path |
|---|---|
| POST | /submissions/:id/vivas (kind=real or practice) → session |
| POST | /vivas/:id/consent · /vivas/:id/mic-check |
| POST | /vivas/:id/token → LiveKit token (TTL 15 min, room-scoped) |
| POST | /vivas/:id/complete (client signal; the agent is authoritative) |
| GET | /vivas/:id (status; no scores for students) |

### Grading (faculty)
| Method | Path |
|---|---|
| GET | /assessments/:id/queue?light=red,amber,green&sort=risk |
| GET | /scorecards/:id (items, evidence, clips signed URLs, integrity, splits) |
| PATCH | /scorecards/:id/items/:itemId · PATCH /scorecards/:id/memo · PATCH /scorecards/:id/splits |
| POST | /scorecards/:id/approve · /assessments/:id/bulk-approve {ids} (green only) |
| POST | /assessments/:id/publish-grades |
| POST | /assessments/:id/calibration · GET calibration result |

### Results & appeals
GET /me/results/:assessmentId · POST /scorecards/:id/appeals · GET /appeals/:id · GET /assessments/:id/appeals (faculty) · POST /appeals/:id/decision {upheld, rejected, retake_granted}

### Reports & audit
POST /reports {kind, scope} → job · GET /reports/:id (signed URL) · GET /audit?entity=... (admin) · POST /audit/export

### People, imports, policies (admin, added 2 Dec 2026)
| Method | Path |
|---|---|
| GET/POST | /programmes/:id/staff · PATCH /staff/:userId (role, sections, active) · DELETE /staff/:userId |
| GET/POST | /programmes/:id/invites · POST /invites/:id/resend · POST /invites/:id/revoke · POST /invites/accept {token} |
| POST | /programmes/:id/imports {kind, sectionId} → upload URL · PUT /imports/:id/columns · GET /imports/:id/rows · PATCH /imports/:id/rows/:rowNo · DELETE /imports/:id/rows/:rowNo · POST /imports/:id/commit {sendInvites} · POST /imports/:id/undo · GET /programmes/:id/imports |
| CRUD | /sections/:id/students (admin) |
| GET/PUT | /programmes/:id/policies (now includes languages, accessibility, retention) |

### Students, accommodations, notes (staff)
| Method | Path |
|---|---|
| GET | /students/:id/profile |
| PUT | /students/:id/accommodation {active, extraTimePct} (approver per policy) |
| GET/PUT/DELETE | /students/:id/note (faculty only) |
| POST | /students/:id/messages · POST /submissions/:id/resubmit-request |
| PUT | /assessments/:id/nudge-settings {autoEnabled} |

### Viva additions
| Method | Path |
|---|---|
| PUT | /vivas/:id/setup {language, mode} (mode=text_only requires an active accommodation) |
| POST | /vivas/:id/identity-check (image sent once, matched, discarded) |
| POST | /vivas/:id/consent {recording, faceMatch, research, textVersion} |
| POST | /vivas/:id/events {kind} (repeat, help, leave, blur) · POST /vivas/:id/code-runs {questionId, code} · POST /vivas/:id/submit {honesty: true} |

### Grievances and privacy
| Method | Path |
|---|---|
| GET/POST | /me/grievances · PATCH /grievances/:id (add details) · POST /grievances/:id/withdraw |
| GET | /programmes/:id/grievances (admin) · POST /grievances/:id/messages · /forward {facultyId} · /resolve · /reopen |
| GET/PUT | /me/consents (student) · GET /programmes/:id/consent-summary (admin) |
| POST | /me/data-requests {type, detail} · GET /programmes/:id/data-requests · POST /data-requests/:id/complete · POST /data-requests/:id/messages |
| GET | /programmes/:id/access-log · POST /programmes/:id/access-log/export · POST /programmes/:id/privacy-report |

Appeals change: `POST /scorecards/:id/appeals` takes `{requestedGrade, reason, evidence?, criterionIds?}`; `POST /appeals/:id/evidence`, `POST /appeals/:id/withdraw`; decisions are `{keep, revise(newGrade), reeval_retake, more_evidence}` plus `POST /appeals/:id/reopen`.

### Notifications
GET /notifications · POST /notifications/:id/read · POST /notifications/read-all

## Visibility rules enforced by the API
- Students never receive AI scores, integrity data or drafts before `published`. Serializers are role-specific (`StudentScorecardDto`, `FacultyScorecardDto`).
- TAs get faculty DTOs but cannot call approve, publish, policy or viva-config endpoints.
- `POST /scorecards/:id/approve` on a red scorecard returns 409 `CLIP_NOT_WATCHED` until the caller has an `access_log` row `watched_clip` for a flagged clip on it (BR-39).
- Staff GETs on submissions, viva artifacts, viva records and student profiles write `access_log` rows (F-PRIV-03).
