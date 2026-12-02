# M2 Assessment builder & rubric: execution plan (agreed 2 Dec 2026)

Scope: web + server. Follows the prototype's `facultyCreate` (3 steps) and the simple-UX rule (minimum views and clicks).

## Decisions (Q&A with Ananya)

| Topic | Decision |
|---|---|
| Builder | Prototype's **3 steps**: 1 Basics · 2 Rubric and outcomes · 3 Viva and publish. Autosaves as a draft; any step can be revisited |
| Sections | Faculty tick which sections get the assessment (default: all of the course's sections) |
| Rubric mapping | **One CO per criterion**; POs are derived from the approved CO-PO matrix and shown read-only |
| AI suggest | **Not built.** Faculty pick COs from a dropdown. Imports stay as they are (students and members) |
| Levels | **Optional per criterion**: faculty can add levels (label, points, descriptor) if they want; otherwise marks + description |
| Templates | "Start from a template" uses the admin's published rubric templates (M1) |
| Exclusions | Starter code / templates **uploaded and stored now** in Supabase Storage (private bucket); M4 uses them |
| Viva config | Prototype set: length (5, 6 or 8 min), number of questions (4, 6 or 8), focus chips (own part, design choices, testing and results, sources used), **require camera and face match** toggle. Own-part split fixed at 70/30 for teams. Languages come from the programme policy (read-only) |
| Test viva | **Hidden until M5** |
| Extras | Clone an assessment (as a new draft); **weight in final grade** field |
| Publish blocks | Marks total 10 · every criterion has an **approved** CO · dates in order and inside the term (opens < due; team lock before due) · at least one section |
| On publish | Snapshot the policy version; **email every enrolled student** in the chosen sections (outbox); it appears on their My assessments straight away |
| After publish | Dates and brief editable. **Rubric edits need a reason** and are audited (rubric revision kept) |
| Faculty nav | Adds **Assessments** (list across their courses: draft / open / closed, with Create and Clone) |
| Student view | **My assessments** (landing, cards with countdowns) + **brief page** (what to submit, deadlines, rubric with COs, viva rules, team size). Submit arrives in M3 |

## Build order (each one end to end → Playwright → commit)

| # | Feature | Server | Web | Playwright check |
|---|---|---|---|---|
| 2.1 | Data model | Prisma: assessments (+ sections, policy version, weight, viva config json), rubric criteria (CO, optional levels), rubric revisions, exclusion files; Storage bucket | — | — |
| 2.2 | Builder step 1 | Create/update draft, sections, dates, late policy, brief, exclusions upload | `/faculty/assessments/new?course=` + `/faculty/assessments/[id]` step 1, autosave | Faculty creates a draft, leaves, comes back: data kept |
| 2.3 | Builder step 2 | Rubric full replace; from template | Criteria editor (marks, CO dropdown, derived POs, optional levels), total bar | Template applied; total ≠ 10 shown |
| 2.4 | Builder step 3 + publish | Viva config; publish validator returns issue list; snapshot; email fan-out | Viva form, checklist, confirm | Publish blocked with issues → fix → publish; emails in /outlook |
| 2.5 | Faculty Assessments list | List across courses, clone | `/faculty/assessments` | Clone makes a new draft |
| 2.6 | After-publish edits | Dates/brief edit; rubric revision with reason (audited) | Edit mode with reason dialog | Rubric change asks for a reason; audit row written |
| 2.7 | Student views | `GET /v1/student/assessments`, `/brief` (no faculty-only fields) | `/student` cards + `/student/assessments/[id]` | Student in Sec A sees it; Sec B student (not chosen) doesn't; brief shows rubric |

Done when all checks pass plus the M0/M1 suites.
