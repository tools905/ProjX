# M1 Backend: Programme Setup

**Goal:** the Programme Admin can set up a term: outcomes, courses, people, rosters and policies.
**Features:** F-PROG-01 Programme & outcomes (POs/PSOs), F-PROG-02 Term, courses, sections & staff assignment, F-PROG-03 CSV roster import with validation report, F-PROG-04 COs + CO-PO matrix (faculty propose, admin approve), F-PROG-05 Programme policies, F-PROG-06 Rubric templates, F-PROG-07 Progress grid data.

## Data model
| Table | Key columns |
|---|---|
| `programmes` | id, institution_id, code, name, accreditation_cycle, status |
| `outcomes` | id, programme_id, kind enum(`PO`,`PSO`), code (PO1..), title, description, version |
| `terms` | id, programme_id, name, starts_on, ends_on, grading_due_on, status (`draft`,`active`,`closed`) |
| `courses` | id, programme_id, term_id, code, name, credits, semester |
| `sections` | id, course_id, name |
| `course_staff` | course_id, user_id, role (`faculty`,`ta`), is_owner |
| `enrolments` | section_id, user_id, roll_no, status |
| `course_outcomes` | id, course_id, code (CO1..), statement, bloom_level, status (`proposed`,`approved`), proposed_by |
| `co_po_matrix` | course_outcome_id, outcome_id, strength smallint 1..3 |
| `programme_policies` | programme_id, similarity_amber_pct (default 15), similarity_red_pct (30), authorship_amber_pct (75), authorship_red_pct (50) (BR-13), viva_min_minutes 5, viva_max_minutes 8, viva_attempts 1, max_retakes 1 (BR-22), practice_viva_enabled, late_policy jsonb, appeal_window_days 7 (BR-32), student_visibility jsonb, version |
| `roster_imports` | id, programme_id, file_id, status, totals jsonb, errors jsonb, created_by |

Policies are **versioned**. Each assessment snapshots the policy version it was published under.

## API
| Method | Path | Permission |
|---|---|---|
| GET/POST/PATCH | `/v1/programmes`, `/v1/programmes/:id` | programme.manage |
| GET/PUT | `/v1/programmes/:id/outcomes` (bulk upsert) | programme.manage |
| CRUD | `/v1/programmes/:id/terms` | programme.manage |
| CRUD | `/v1/terms/:id/courses`, `/v1/courses/:id/sections` | programme.manage |
| PUT | `/v1/courses/:id/staff` | programme.manage |
| POST | `/v1/programmes/:id/roster-imports` (multipart CSV) → 202 jobId | programme.manage |
| GET | `/v1/roster-imports/:id` (status, row errors, downloadable error CSV) | programme.manage |
| POST | `/v1/roster-imports/:id/commit` | programme.manage |
| GET/PUT | `/v1/courses/:id/outcomes` | faculty proposes (`status=proposed`); admin approves |
| PUT | `/v1/courses/:id/co-po` | same |
| POST | `/v1/courses/:id/outcomes/approve` | programme.manage |
| GET/PUT | `/v1/programmes/:id/policies` | programme.manage |
| GET | `/v1/terms/:id/progress` | programme.view → rows per course: enrolled, submitted, viva_done, graded, published, overdue flag |
| GET | `/v1/faculty/me/courses` | faculty landing |

## Worker jobs
- `roster.validate`: parses CSV with papaparse (streaming). Columns are `roll_no,name,email,section,course_code[,team_hint]`. Validates email domain, duplicates in the file and in the DB, unknown section or course, and malformed rows. Writes `errors[]` with row number, column and reason. Does not write anything else.
- `roster.commit`: inserts users and enrolments in batches of 500 in one transaction per batch, and is idempotent on (section, email). It then publishes `notify.roster_import_done`, which sends an "import finished with errors" email if needed.
- `progress.refresh`: materialised view `term_progress_mv` refreshed every 10 minutes and on grade events.

## Rules
- POs are edited only while there are no published assessments in an active term for the programme. Otherwise a new outcome `version` is created.
- A CO-PO strength must be 1, 2 or 3. Each CO must map to at least 1 PO before the course can publish an assessment (enforced in M2).
- CSV max 5 MB and 10,000 rows.

## Tasks
- [ ] M1-BE-01 Migrations for all tables above + seed update
- [ ] M1-BE-02 Programme & outcomes CRUD with versioning rule
- [ ] M1-BE-03 Terms/courses/sections CRUD + staff assignment
- [ ] M1-BE-04 Roster import: upload, `roster.validate`, error report CSV, commit, idempotency
- [ ] M1-BE-05 COs + CO-PO matrix with propose/approve workflow + audit
- [ ] M1-BE-06 Policies with versioning + defaults
- [ ] M1-BE-07 Progress materialised view + endpoint
- [ ] M1-BE-08 `/v1/faculty/me/courses` with counts (assessments, pending grading)

## Tests
- Roster fixture CSVs: clean, 5 bad rows, duplicate emails, 10k rows (perf < 30s).
- Re-committing the same import makes no duplicate enrolments.
- A faculty member cannot approve their own CO proposal. An admin can.

## Acceptance criteria
- An admin imports 150 students from a CSV with 3 bad rows, sees exactly those 3 rows with reasons, fixes them, re-uploads and commits.
- Faculty see only their assigned courses, and students see none of the M1 admin data.
- Changing a policy does not change assessments that are already published.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- **F-PROG-08 People and roles:** `staff_invites` table, invite/resend/revoke/accept endpoints, 7-day expiry (BR-48), deactivate/reactivate/remove (self-protection), audit.
- **F-PROG-09 Import wizard:** `roster_imports` gains `kind` (students, staff, teams), `column_map`, `send_invites`, `undone_at`; `roster_import_rows` stores each row and the entity it created so `roster.undo` can reverse it (BR-49). Accept .csv and .xlsx up to 10 MB. Row checks: university email domain, duplicate roll number, unknown section.
- **F-PROG-10:** section student CRUD for programme admins (remove keeps grades in the audit log).
- **F-PROG-11:** policies gain `viva_languages`, `text_only_extra_pct` (50), `accommodation_approver`, `recording_retention_days` (30), `integrity_report_retention_days` (180), `citation_flag_min` (2). Defaults for thresholds change to similarity red > 30 / amber > 20, authorship red < 65 / amber < 80 (BR-13).
- Tests: undo removes created rows but keeps users who already signed in; expired invite cannot be accepted.
