# M1 Web: Programme Setup (Admin + Faculty course view)

**Features:** F-PROG-01 to F-PROG-07.

## Screens
### `/admin`: Programme dashboard (landing)
- KPI tiles: courses active, submissions %, vivas done %, graded %, published %, overdue courses.
- **Progress grid**: rows = courses, columns = Enrolled · Submitted · Viva · Graded · Published, with cell bars and a red "overdue" chip. Filter by term/semester. Row click → course detail. Data from `GET /v1/terms/:id/progress`, refreshed every 60 seconds.
- Empty state (no term): "Set up your first term" → `/admin/terms/new`.

### `/admin/outcomes`: POs & PSOs
- Editable table (code, title, description), add row, reorder, bulk paste from spreadsheet (tab-separated parser).
- Banner when the outcomes are locked by published assessments: "Edits create version N+1".
- Save → `PUT /v1/programmes/:id/outcomes`.

### `/admin/terms`, `/admin/terms/[id]`
- Term form (name, dates, grading due date). Course list with "Add course" sheet (code, name, credits, semester, sections). Staff assignment with a searchable people picker (faculty/TA, owner toggle).

### `/admin/roster`: CSV import
1. Download template CSV.
2. Drop zone (5 MB max, .csv only) → upload → `useJob` progress.
3. **Validation report**: totals (valid/invalid), error table (row, column, value, reason), "Download error rows as CSV".
4. Commit button turns on when invalid = 0 or after "Skip invalid rows" is confirmed.
5. Result summary with link to the course rosters.

### `/admin/courses/[id]`: COs & CO-PO
- CO list (code, statement, Bloom level, status badge proposed/approved).
- **CO-PO matrix** editor: grid COs × POs/PSOs, cells cycle through –/1/2/3 by click or keyboard (1, 2, 3, 0 keys), with a row validation warning when a CO maps to no PO.
- Approve-all-proposed button (admin). Faculty see the same screen at `/faculty/courses/[id]` with "Propose" instead of "Approve".

### `/admin/policies`
Sections: Integrity thresholds (sliders with number inputs: similarity amber % [15], red % [30], authorship amber % [75], red % [50], per BR-13); Viva defaults (min/max minutes, attempts, practice on/off); Late policy (mode, grace minutes, penalty %/day); Appeals (window days [7], BR-32); Student visibility (toggles: show similarity %, show citation flags, show per-criterion feedback). Save shows "Applies to assessments published after now".

### `/faculty`: My courses (faculty landing)
Course cards: code, name, section count, students, assessments (draft/published), "N to grade" badge. Empty state if nothing is assigned.

## Validation (client mirrors server zod)
Dates in order. CO-PO cells only 1 to 3. PO codes unique. Thresholds amber < red.

## Tasks
- [ ] M1-WEB-01 Admin dashboard KPI tiles + progress grid
- [ ] M1-WEB-02 Outcomes editor with paste-from-sheet + version banner
- [ ] M1-WEB-03 Terms + courses + sections + staff assignment
- [ ] M1-WEB-04 Roster import wizard with validation report + error CSV download
- [ ] M1-WEB-05 CO list + CO-PO matrix editor (keyboard accessible grid)
- [ ] M1-WEB-06 Propose/approve flow UI for faculty vs admin
- [ ] M1-WEB-07 Policies form with sections + help text
- [ ] M1-WEB-08 Faculty My courses page + course overview

## Tests
Playwright: import fixture CSV with errors → fix → commit; edit matrix by keyboard; faculty propose → admin approve. Axe checks on each page.

## Acceptance criteria
- An admin sets up a term with 4 courses, imports 150 students and approves COs in under 15 minutes with seed files.
- The matrix grid can be used fully by keyboard and screen reader (role=grid, aria labels "CO2 to PO5 strength 3").

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- **Settings** nav item with sub-nav/tabs: Term setup, People and roles (W-ADM-05, F-PROG-08), Policies (W-ADM-06 incl. Languages and fairness, Accessibility, Data security and privacy cards, F-PROG-11).
- **Rosters** (W-ADM-04, F-PROG-09): four-step wizard (Upload → Match columns → Check rows → Import) for students, faculty or teams; recent imports with Fix rows and Undo import.
- **Students** admin variant (F-PROG-10): Add student per batch card, Edit, Remove.
