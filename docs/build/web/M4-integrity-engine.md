# M4 Web: Integrity Views

**Features:** F-INT-01 to 07 (display), admin integrity trends (F-PROG-07, P1).

## Faculty
### Integrity panel (inside submission drawer, and reused in the M6 evidence card)
- **Integrity light** (green/amber/red) + reasons as sentences.
- Similarity: overall %, breakdown by Batch / Code / Web, top 5 sources (peer name or URL) with %.
- **Compare view** `/faculty/assessments/[id]/compare?a=&b=`: two-pane synced scroll with highlighted matching spans (color-coded by match). For code, diff-style with line numbers. Toggle "Hide excluded template text".
- Citations table: reference, status chip (Verified / Mismatch / Not found / Unparseable), matched record (title, year, DOI link), "Mark as OK" (faculty override with a note, audited).
- Contribution: commits per member (bar), files touched vs claimed (overlap %).

### Assessment integrity summary (Tracker tab header)
Counts by light, a similarity distribution histogram, and jobs still running (progress).

## Admin `/admin/integrity`
- Term filter. Matrix courses × light counts, trend over terms (line), top courses by red %, citation not-found rate.
- Drill-down to an assessment summary (no individual student content for admin unless they also hold a faculty role in that course).

## Student
Shows similarity % and citation flags only when policy visibility allows, with neutral wording ("These checks help your faculty; they are not a verdict.").

## Tasks
- [ ] M4-WEB-01 `IntegrityLight` + reasons component (shared with M6)
- [ ] M4-WEB-02 Similarity breakdown + sources list
- [ ] M4-WEB-03 Compare view (text spans + code diff)
- [ ] M4-WEB-04 Citations table + override
- [ ] M4-WEB-05 Contribution chart
- [ ] M4-WEB-06 Tracker integrity summary + histogram
- [ ] M4-WEB-07 Admin integrity trends page (charts follow `docs/design` dataviz rules)
- [ ] M4-WEB-08 Student visibility-conditional display

## Acceptance criteria
- Faculty go from a red light to the matching spans in 2 clicks.
- Colours are not the only signal: the light has an icon and a text label (accessibility).
