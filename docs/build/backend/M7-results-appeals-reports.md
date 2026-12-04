# M7 Backend: Results, Appeals, Reports & Notifications

**Goal:** publish grades, give students clear feedback and an appeal route, produce accreditation reports and LMS exports, and send the right notice at the right time.
**Features:** F-GRADE-04 Publish grades, F-RES-01 Student results & feedback memo, F-APL-01 Raise appeal within window, F-APL-02 Faculty answer appeal (+ retake), F-APL-03 Appeal tracking, F-RPT-01 Course CO attainment, F-RPT-02 Programme CO-PO attainment, F-RPT-03 NAAC/NBA report packs (PDF/XLSX), F-RPT-04 LMS grade export (CSV, Moodle/Canvas formats), F-RPT-05 Audit log export, F-NOTIF-01 In-app notification centre (+ Expo push, P1), F-NOTIF-02 Email (Gmail API, preferences & digests), F-NOTIF-03 Scheduler (pg-boss cron).

## Data model
| Table | Key columns |
|---|---|
| `grade_publications` | id, assessment_id, published_by, published_at, scorecard_count, snapshot_file_id |
| `appeals` | id, scorecard_id, user_id, criterion_ids[], reason_md, attachments[], status (`open`,`in_review`,`upheld`,`partially_upheld`,`rejected`,`withdrawn`), response_md, responded_by, responded_at, outcome_delta |
| `attainment_snapshots` | id, scope (`course`,`programme`), scope_id, term_id, data jsonb, method jsonb, created_at |
| `reports` | id, kind (`co_attainment`,`co_po_attainment`,`naac_criterion2`,`nba_sar_co`,`lms_export`,`audit_export`), params, status, file_id, requested_by |
| `notifications` | id, user_id, type, title, body, link, data, read_at, created_at |
| `notification_deliveries` | notification_id, channel (`email`,`push`), status, provider_id, error, attempts |
| `notification_prefs` | user_id, type, email bool, push bool |

## Publish
`POST /v1/assessments/:id/publish-grades` (`grade.publish`): every scorecard must be approved, or it is excluded with an explicit list. Sets `grades_published_at`, freezes `total_final`, writes a snapshot (CSV in storage), opens the appeal window (`now + appeal_window_days`), and notifies students. Corrections after publish only go through appeal or a `regrade` with a reason, both audited.

## Student results
`GET /v1/students/me/results/:assessmentId` returns per-criterion final points, level descriptors, feedback memo, late penalty, appeal window and status. It exposes integrity details only when the programme's `student_visibility` allows. AI-only fields (model points, authorship %) are never exposed.

## Appeals
- Created only inside the window, once per scorecard (with further replies in a thread). Min 50 characters of reason, and must name the disputed criteria.
- Faculty see it in the queue with an "Appeal" badge. Responding can change scores (a new `grade_edits` row), grant a viva retake (M5), or reject. Students are notified.
- An appeal not answered within N days escalates to the programme admin (`appeal.escalate` cron).

## Attainment calculation (configurable `method`)
- For each CO: attainment % = share of students scoring ≥ target% (default 60%) on criteria mapped to that CO (weighted by `criterion_outcomes.weight`). Level 3 if ≥ 70% of students, 2 if ≥ 60%, 1 if ≥ 50%, otherwise 0 (thresholds set in policies).
- PO attainment = Σ(CO level × CO-PO strength) / Σ strength over all mapped COs, across the programme's courses for the term.
- Snapshots are stored, so a report can be reproduced exactly later.

## Reports (worker `report.generate`)
- PDF via `@react-pdf/renderer` templates in `packages/shared/reports` (cover, method, tables, charts as SVG). XLSX via `exceljs`.
- Packs: course CO attainment; programme CO-PO matrix with attainment; NBA SAR criterion 3 tables (CO-PO mapping and attainment); NAAC criterion 2.6 (learning outcomes evidence).
- LMS export: generic CSV (`email, roll_no, assessment, total, max, grade`) plus Moodle gradebook and Canvas CSV formats. LTI grade passback is out of scope for the MVP and comes at go-live.
- Audit export: filtered CSV, streamed, with a SHA-256 for the whole file shown for inspectors.

## Notification service
- `NotificationService.emit(type, recipients, payload)` writes the in-app row, then enqueues `notify.email` and `notify.push` according to the matrix in the Journeys doc and user prefs.
- Email: Gmail API `users.messages.send` with a service account and domain-wide delegation, MJML templates, plain-text alternative. Throttled to stay under Gmail daily limits (counter in DB). Daily digest job for "red integrity cases".
- Push: Expo Push API in batches of 100. Receipts checked after 15 minutes, and dead tokens removed.
- Realtime: inserting into `notifications` broadcasts on `user:<id>` via Supabase Realtime, so the bell updates instantly.

Event → type keys: `assessment.published`, `team.invite`, `deadline.48h`, `submission.receipt`, `claim.disputed`, `viva.unlocked`, `viva.deadline.24h`, `processing.failed`, `integrity.red_digest`, `grading.ready`, `grades.published`, `appeal.raised`, `appeal.answered`, `grading.overdue`, `roster.import_errors`.

## API
`POST /v1/assessments/:id/publish-grades`, `GET /v1/students/me/results`, `GET /v1/students/me/results/:assessmentId`, `POST /v1/scorecards/:id/appeals`, `GET /v1/appeals?assessmentId=&status=`, `GET /v1/appeals/:id`, `POST /v1/appeals/:id/respond`, `POST /v1/appeals/:id/withdraw`, `POST /v1/reports {kind, params}` → 202, `GET /v1/reports/:id`, `GET /v1/notifications?cursor=`, `POST /v1/notifications/read {ids|all}`, `GET/PUT /v1/me/notification-prefs`, `GET /v1/audit?filters` + export.

## Tasks
- [ ] M7-BE-01 Tables + DTOs
- [ ] M7-BE-02 Publish grades + snapshot + appeal window + notifications
- [ ] M7-BE-03 Student results endpoints with visibility filtering (tested for leaks)
- [ ] M7-BE-04 Appeals lifecycle + escalation cron
- [ ] M7-BE-05 Attainment engine (pure functions, table-driven tests against a hand-computed spreadsheet)
- [ ] M7-BE-06 Report generator: PDF + XLSX templates for the 4 packs
- [ ] M7-BE-07 LMS export formats
- [ ] M7-BE-08 Audit query + streamed export with file hash
- [ ] M7-BE-09 NotificationService + in-app + Realtime broadcast
- [ ] M7-BE-10 Gmail API sender + MJML templates for every email event + throttle + digest
- [ ] M7-BE-11 Expo push sender + receipts + token cleanup
- [ ] M7-BE-12 Preferences + `grading.overdue` cron

## Acceptance criteria
- Before publish, no student endpoint returns any score (automated leak test across every student route).
- Attainment numbers match a hand-calculated reference spreadsheet exactly for the seed data.
- Appeals are refused after the window closes, and an upheld appeal changes the score and leaves a full audit trail.
- Every event in the notification matrix produces the right in-app, email and push deliveries.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- **Appeals change:** create with `requestedGrade` + reason (≥ 50 chars) + optional evidence and criteria (BR-32); `POST /appeals/:id/evidence`, `/withdraw` (no re-raise, BR-52); decisions keep / revise / re-evaluation (retake within 7 days) / more evidence; `/reopen`.
- **F-GRV-01/02 grievances:** `grievances`, `grievance_messages`; ref `GRV-nnnn`; status open → in_progress → resolved / withdrawn; forward to faculty; 3-working-day reply hint (BR-45); notifications: new grievance (admin), answered/resolved (student), forwarded (faculty).
- **F-PRIV-02 data requests:** `data_requests` with `due_at` (export 72 h, correction 3 working days, deletion 30 days, BR-46); `privacy.export` and `privacy.delete` jobs; `cron.privacy_due` alert.
- **F-PRIV-03:** access log list + CSV export; privacy report PDF via `reports.generate` (kind `privacy`).
- **F-PRIV-04:** `cron.cleanup` deletes recordings + clips 30 days after the appeal window and integrity reports 180 days after publish (BR-37), with an audit row per deletion.
