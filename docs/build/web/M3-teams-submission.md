# M3 Web: Teams & Submission

**Features:** F-TEAM-01 to 02, F-SUB-01 to 07.

## Student
### `/student/assessments/[id]/team`
- No team: "Create team" (name) or "Join with invite". Pending invites list with Accept/Decline.
- In team: members with status, invite by email/roll number (autocomplete from section roster), leave team, lock countdown. After lock: read-only with "Team locked on …".
- Validation: size between min and max. Can't invite someone already in a team.

### `/student/assessments/[id]/submit`
1. **Files**: a drop zone for each deliverable, with Uppy + TUS (resumable, per-file progress, pause/resume, retry). Client-side checks for type and size. Or a **Repo link** tab (URL + GitHub handle confirmation).
2. **Own parts** (team and individual): add claims as label + locator (file picker, then page range for PDFs or path glob for code, heading for docx) + description. Teammates' claims are shown read-only with their status.
3. **Review**: file list with sizes, claims, a late warning if past due (with the penalty explained), and a declaration checkbox ("This is my/our own work…").
4. **Submit** → **Receipt** screen: receipt code, timestamp, per-file SHA-256, manifest hash, "Download receipt PDF", "Email sent to you". Then a **processing status** stepper (Extracting → Checking → Preparing viva) live via Realtime `submission:<id>`, ending in "Viva unlocked" or a failure with a retry message.
- Resubmit before the deadline: "Replace submission" creates a new version. Older versions are listed.
- Claim review panel: for each teammate claim, Confirm or Dispute (needs a comment). The dispute badge is visible to the whole team.

## Faculty
### Teams tab
Table of teams and members, unassigned students list, drag a member between teams (only before lock, or faculty override with a reason), Import CSV, "Lock teams now".

### Tracker tab
Filters: Not submitted · Late · Processing · Failed · Disputed · Ready for viva · Viva done. Columns: student/team, status, submitted at, late min, files, claims status, viva status. Row actions: view submission, retry processing, nudge. Bulk "Nudge selected" (with message preview). Live counts.

### Submission detail drawer (faculty)
Files (signed URL preview: PDF viewer with pdf.js, code viewer with syntax highlight), claims with review history, receipt, versions.

## Public `/receipts/[code]`
Verify a receipt: shows assessment title, timestamp and file hashes only. No names.

## States
Upload interrupted → "Paused, resume" (TUS keeps the offset). Processing failed → the reason in friendly words + "Faculty has been notified". Deadline passed + reject policy → submit disabled with an explanation.

## Tasks
- [ ] M3-WEB-01 Team page (create/join/invite/leave/lock states)
- [ ] M3-WEB-02 Uppy TUS uploader component with per-deliverable zones
- [ ] M3-WEB-03 Repo link tab
- [ ] M3-WEB-04 Claims editor with file-aware locators
- [ ] M3-WEB-05 Review + declaration + submit + receipt screen + receipt PDF
- [ ] M3-WEB-06 Realtime processing stepper
- [ ] M3-WEB-07 Teammate claim confirm/dispute
- [ ] M3-WEB-08 Faculty Teams tab with drag-and-drop + import + lock
- [ ] M3-WEB-09 Faculty Tracker with filters, bulk nudge
- [ ] M3-WEB-10 Submission detail drawer with PDF/code viewers
- [ ] M3-WEB-11 Public receipt verify page

## Tests
Playwright: team of 3 forms → each claims a module → one disputes → faculty sees the dispute in the tracker. Upload with a simulated network drop resumes (route interception). The receipt hash matches the fixture hash.

## Acceptance criteria
- Submitting takes 3 screens or fewer after the files are chosen. The receipt appears within 3 seconds of submit.
- The processing status updates without refreshing.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Student brief + team card (W-STU-03): invite banner Accept/Decline, Create team, Invite classmate, Leave team.
- Submit page (W-STU-04): live 4-check list during upload, part chips, declaration gates Submit.
- Tracker (W-FAC-05a): Automatic nudges toggle with the three rules, Last nudged column, Nudge all late or stuck.
