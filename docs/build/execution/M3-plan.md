# M3 Teams & submission: execution plan (draft, 2 Dec 2026)

Scope: web + server. Mobile comes later as one pass. Features: F-TEAM-01/02, F-SUB-01…07, plus **configurable deliverables** in the builder (extends F-ASMT-02).

## Decisions (Q&A with Ananya)

| Topic | Decision |
|---|---|
| Team forming | **Students only.** A student creates a team and invites classmates, who can accept or decline. Students can also leave a team. No faculty create/import for now |
| Team scope | **Faculty toggle per assessment**: same section only (default) or across any section the assessment was published to |
| Team size | Assessment `teamMin`/`teamMax` (BR-09); invites blocked once the team is full |
| Team lock | Automatic at `teamLockAt` (pg-boss job) or manual Lock/Unlock by faculty. After lock, only faculty change membership (BR-09) |
| Unassigned at lock | Faculty email listing them; Teams page shows an "Unassigned students" banner with Nudge, and **faculty place them by hand** (this is the only faculty membership edit) |
| Deliverables | **Google-Form-style "What to submit"** in builder step 1. Item types: **File upload** (allowed types, max size, max files), **Git repo link**, **URL link**, **Text answer** (short/long, optional word limit). Each item has a label, help text and a required switch |
| Default deliverables | Prefilled: required "Project files" (PDF/DOCX/ZIP, 50 MB total, multiple files) + optional repo link. Publish blocked if the list is empty |
| Deliverable edits after publish | **Fully editable.** Each change needs a reason and is audited. Existing submissions stay valid. Removed items are hidden but kept in old versions. A newly required item emails affected students and shows a "Needs update" badge until the due date |
| Upload | Multiple files, resumable upload (TUS) straight to a private Supabase Storage bucket through signed upload URLs. File type checked by extension + magic bytes |
| Virus scan | `scan-file` pg-boss job behind a `VirusScanner` interface; the M3 implementation is a magic-byte/type check (ClamAV won't run on Render free). A failed scan rejects the file and notifies the student |
| Git repo | Public GitHub only. Checked via GitHub API (`GITHUB_TOKEN` in env); default-branch HEAD commit SHA pinned at submit and shown on the receipt |
| Who submits | **Any member, one submission per team.** Final submit needs every part to have an owner (BR-10) and every member to tick the own-work declaration |
| Module claims | Always on for team assessments. The **team defines its parts**, and each member claims at least one |
| Confirm / dispute | Until **due + 48 h** (BR-11). A dispute needs a reason and emails the claimant, teammates and faculty. Faculty resolve it on the Teams page (uphold or reassign); unresolved disputes go to the M6 scorecard |
| Resubmit | Replace until the hard cutoff. A replacement before the due date gets a new receipt; after the due date it is marked **late**, with the penalty recorded (applied in M6). All versions kept (BR-12). Faculty can reopen a final submission |
| Live checks (submit page) | Fingerprint shown as done. Similarity, authorship and citations say "Runs after you submit" (built in M4) |
| Receipt | Receipt ID, server time (IST), on time/late + penalty, SHA-256 per file + combined fingerprint, repo commit SHA, submitter. Shown on screen with Copy; **emailed to every team member** (outbox) |
| Processing status | Real states: Received → Scanned → Waiting for checks. The pg-boss `process-submission` job stops there; M4 adds the next steps |
| Nudges (BR-50) | pg-boss jobs: auto team lock, 48 h deadline nudge, processing-failed nudge. Per-assessment auto-nudge toggle (on by default) |
| Tracker | Prototype set: KPIs (submitted, late, viva not taken, stuck), auto-nudge toggle, per-student Nudge, "Nudge all late or stuck", last nudged. Manual nudge cooldown 12 h |

**Carried to M5:** when the viva time limit set by faculty is reached (e.g. 8 min), the viva hard-stops completely. No overrun.

## Build order (each one end to end → Playwright → commit)

| # | Feature | Server | Web | Playwright check |
|---|---|---|---|---|
| 3.1 | Data model | Prisma: deliverable items, teams, team members, invites, submissions, submission versions, files, answers, module parts + claims, claim reviews, nudges; assessment `crossSectionTeams`, `autoNudges`; Storage bucket `submissions` | — | — |
| 3.2 | Deliverables builder | Items CRUD in draft; default set; publish check (non-empty); after-publish edit with reason, audit, "needs update" fan-out | "What to submit" editor in step 1 (add/reorder/remove, type settings) | Faculty adds text + URL items, publishes; later adds a required item with a reason → student emailed |
| 3.3 | Teams (student) | Create, invite (scope rule), accept/decline, leave; size limits | "Your team" card on the brief + modals | A invites B → B accepts; C from other section blocked unless toggle on; full team blocks invites |
| 3.4 | Team lock + faculty | Lock/unlock, auto-lock job, unassigned list, place student, faculty email | `/faculty/assessments/[id]/teams` | Lock date passes → locked; student can't leave; faculty places unassigned student |
| 3.5 | Upload + scan | Signed TUS upload, magic-byte check, `scan-file` job, SHA-256 | Submit page: dynamic form from deliverables, drop zone, progress, replace | 2 files uploaded and fingerprinted; .exe renamed to .pdf rejected |
| 3.6 | Repo, URL, text | GitHub check + commit pin; URL/word-limit checks | Fields on the submit page | Bad repo rejected; good one shows commit SHA |
| 3.7 | Parts + claims + submit | Team parts, claims, all-declared gate, final submit, versioning, late flag | "Which parts did you work on?", declarations, Submit | Submit blocked until all parts owned and all declared; late flag after due |
| 3.8 | Receipt + status | Receipt record, emails, `process-submission` job states | Receipt page + processing trail, Copy | Receipt in < 5 s; email in /outlook for each member |
| 3.9 | Confirm / dispute | Confirm/dispute until due+48 h, notifications, faculty resolve | Claims on receipt page + dispute modal; faculty resolve on Teams page | Dispute emails teammate + faculty; faculty reassigns |
| 3.10 | Tracker + nudges | KPIs, nudge (cooldown), bulk nudge, toggle, 48 h + failed jobs | `/faculty/assessments/[id]/tracker`; student My assessments progress steps | Toggle off → no auto nudge; manual nudge logged with time |

Every mutation goes through Zod validation and a role/scope guard, and is audited. Students never see integrity results or scores (BR-02). Done when all checks pass plus the M0–M2 suites, and `pnpm lint typecheck test` is green.

## As built (2 Dec 2026)

Differences from the plan above, and why:

| Plan | Built | Why |
|---|---|---|
| Resumable (TUS) upload | Direct browser upload to a one-time **signed upload URL** with a progress bar; 50 MB cap | Supabase signed URLs give private, direct uploads without a new client library. TUS can be added later if large files over weak networks fail |
| `scan-file` pg-boss job | The file check (magic bytes vs extension) + SHA-256 runs **when the upload finishes**, so a bad file is rejected on the spot. The `submission.process` job re-reads every file after submit and checks its fingerprint | Students learn immediately that a file is wrong, not after submitting |
| Teams page + Tracker page | **One "Students" page per assessment** with two tabs: Submissions and Teams (team work only) | Fewer pages (simple-UX rule) |
| Faculty "reopen" a submission | Not needed: students can **Replace submission** until the hard cutoff; the last receipt stays active until they submit again | Same outcome, fewer controls |
| Faculty remove/place members | Faculty can place students without a team and remove members **after lock**, before the team submits | BR-09 |
| 48 h nudge, auto-lock | One `assessments.sweep` job every minute (pg-boss schedule), idempotent | One scheduler, safe to re-run |

Also: any change to a team's submission (file, answer, part) clears everyone's own-work tick, so each member confirms the final version. A student can't leave a team after it has submitted. `GITHUB_TOKEN` is optional (60 checks an hour without it).
