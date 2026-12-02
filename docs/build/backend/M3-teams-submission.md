# M3 Backend: Teams & Submission

**Goal:** students form teams, submit files or a repo once with clear proof, and tag the parts they own. Teammates confirm or dispute those claims.
**Features:** F-TEAM-01 Team formation (student create/join/invite; faculty create/import), F-TEAM-02 Lock teams (manual or at lock date), F-SUB-01 Assessment brief, F-SUB-02 Upload (resumable files or Git repo link; late handling & resubmission before deadline), F-SUB-03 Module/section tagging, F-SUB-04 Teammate confirm/dispute, F-SUB-05 Receipt (timestamp + SHA-256), F-SUB-06 Processing status, F-SUB-07 Submission tracker + auto nudges.

## Data model
| Table | Key columns |
|---|---|
| `teams` | id, assessment_id, name, created_by, locked_at, source (`student`,`faculty`,`import`) |
| `team_members` | team_id, user_id, status (`invited`,`joined`,`left`), invited_by |
| `submissions` | id, assessment_id, team_id nullable, user_id nullable, version, status (`draft`,`submitted`,`processing`,`ready_for_viva`,`failed`), submitted_at, is_late, late_minutes, repo_url, repo_commit_sha, receipt_id |
| `submission_files` | submission_id, file_id, role (`report`,`code`,`model`,`slides`,`other`), extracted_text_path, page_count |
| `receipts` | id (public short code), submission_id, manifest jsonb [{name,size,sha256}], manifest_sha256, issued_at, signature (HMAC) |
| `module_claims` | id, submission_id, user_id, label, locator jsonb (file + page range / heading / path glob), description, status (`claimed`,`confirmed`,`disputed`,`resolved`) |
| `claim_reviews` | claim_id, reviewer_id, decision (`confirm`,`dispute`), comment |
| `nudges` | assessment_id, user_id, kind, sent_at |

## Upload flow (same for web and mobile)
1. `POST /v1/assessments/:id/submissions/draft` creates or returns the draft for the user or team.
2. `POST /v1/submissions/:id/upload-urls {files:[{name,size,mime}]}` checks allowed types (pdf, docx, pptx, xlsx, ipynb, zip, txt, md, py, js, ts, java, c, cpp) and limits (100 MB per file, 500 MB total, per architecture/08), then returns Supabase **TUS resumable** upload URLs so mobile uploads survive network drops.
3. The client uploads, then calls `POST /v1/submissions/:id/files/complete`. The server checks the object exists, computes SHA-256 from a storage stream (the server's hash is the source of truth; the client hash is optional, for early mismatch warnings), then scans it (ClamAV on worker, or skipped with a flag in the MVP).
4. `POST /v1/submissions/:id/submit` locks the version, writes the receipt and manifest hash, sets `is_late`, enqueues `submission.process`, and notifies with a receipt email.
5. Resubmitting before the deadline creates `version+1`. Older versions are kept, and the latest one is graded.

## Repo link
`POST /v1/submissions/:id/repo {url}` validates it is a GitHub or GitLab URL that is public or has the institution's GitHub App installed. On submit, the HEAD commit SHA is pinned and `repo.snapshot` downloads a tarball into storage, so later pushes have no effect.

## Worker jobs
- `submission.process`: runs the steps below with a progress field the clients can watch.
  1. extract text (pdf-parse, mammoth for docx, pptx via officeparser, ipynb JSON). Code is stored as a file tree.
  2. chunk and store `submission_chunks` (for viva grounding and similarity).
  3. enqueue M4 integrity jobs.
  4. when the needed jobs finish, set the status to `ready_for_viva` and notify "Viva unlocked". A failure sets `failed`, notifies the student and faculty, and offers retry.
- `repo.snapshot`: tarball, plus commit history (author, files, lines) saved for authorship in M4.
- `nudge.scan` (cron hourly): finds students with nothing submitted 48 hours before the deadline, students whose viva is not taken 24 hours before its deadline, and pending claim reviews. Sends each nudge once (the `nudges` table makes it idempotent).

## Rules
- Team actions are blocked after `team_lock_at`. After lock, only faculty can move members.
- Every team member must have at least 1 claim before submit (configurable). Claims may not overlap 100% (a warning only).
- A dispute notifies faculty and the claimant. It is resolved by faculty in M6, and an unresolved dispute raises the case's queue priority.
- Late policy: `accept|accept_with_penalty|reject` with a grace period and a penalty of x% a day, applied at scoring.

## API summary
Teams: `GET/POST /v1/assessments/:id/teams`, `POST /v1/teams/:id/invites`, `POST /v1/team-invites/:id/accept|decline`, `POST /v1/teams/:id/leave`, `POST /v1/assessments/:id/teams/import` (CSV), `POST /v1/assessments/:id/teams/lock`.
Submissions: endpoints above + `GET /v1/submissions/:id` (status, files, claims, receipt), `GET /v1/receipts/:code` (verify), `PUT /v1/submissions/:id/claims`, `POST /v1/claims/:id/review`.
Faculty: `GET /v1/assessments/:id/tracker?filter=not_submitted|late|processing|failed|disputed`, `POST /v1/assessments/:id/nudge {userIds}`.

## Tasks
- [ ] M3-BE-01 Migrations + DTOs
- [ ] M3-BE-02 Team create/invite/accept/leave + lock rules + notifications (team invite)
- [ ] M3-BE-03 Faculty team CSV import + lock
- [ ] M3-BE-04 Draft submission + TUS upload URLs + complete + server SHA-256
- [ ] M3-BE-05 Submit: versioning, late calc, receipt + HMAC, receipt email
- [ ] M3-BE-06 Repo link validation + snapshot job
- [ ] M3-BE-07 Text extraction pipeline + chunks table
- [ ] M3-BE-08 Module claims CRUD + review + dispute notifications
- [ ] M3-BE-09 Processing orchestration + `ready_for_viva` + failure path + retry endpoint
- [ ] M3-BE-10 Tracker endpoint + manual nudge + `nudge.scan` cron
- [ ] M3-BE-11 Realtime: broadcast submission status on channel `submission:<id>`

## Acceptance criteria
- A 60 MB upload on a throttled connection resumes after a drop and completes on mobile.
- The receipt shows the same SHA-256 as `shasum -a 256` of the original file, and `/v1/receipts/:code` verifies it.
- Submitting after the deadline under the `reject` policy is blocked with a clear message. Under `accept_with_penalty`, it is marked late.
- A dispute notifies both the claimant and faculty.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- **F-TEAM-01:** decline invite and leave team (before lock) endpoints.
- **F-SUB-07:** `nudge_settings.auto_enabled` per assessment (default true) and `nudges` history (manual or automatic, who, when) for the tracker's "Last nudged" column (BR-50).
- Staff reads of submissions write `access_log` rows.
