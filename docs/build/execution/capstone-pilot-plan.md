# Capstone pilot: AI project evaluation — execution plan (draft, 2 Dec 2026)

Supersedes the order in `M4-M6-plan.md`. Source: call notes (2 Dec) + Q&A with Ananya.

**Goal for tomorrow (local demo):** faculty set up an assessment that becomes a frozen *source of truth* → students submit → AI evaluates every project independently against it → faculty see a ranked batch with reasons → publish → students see results and can raise grievances → faculty rulings become clarifications the AI reuses. **Viva is out of this round.**

Pilot: Deloitte AI workshop capstones (internal). Programme admin stays as built but is not the focus; course-outcome (CO-PO) work is "nice to have".

## Decisions

| Topic | Decision |
|---|---|
| Theme | **Dark only.** The dark tokens in `prototype.css` become the only theme |
| Batches | Programme admin stays as built. **Faculty can also add batches** by uploading our Excel template |
| Student template | Excel (.xlsx/.csv): **name, email, university ID, admission number, gender, batch details**. We ship the template file |
| Student login | Upload sends each student a **welcome email**; they sign in with email + 6-digit code (existing flow) |
| Student views | **Two only:** *Live projects* (brief, team, submit, receipt) and *Grades* (published result, reasoning, raise grievance) |
| Faculty views | *My courses* (live courses/batches) · create/edit assessment · *Results* per assessment (ranking + drill-down + grievances) |
| Create assessment | Two ways: **upload a document** (our Word template fills fields exactly; any other PDF/DOCX brief is read by AI, which fills what it finds and marks the rest "please check") or **build by hand**. Same screens either way |
| AI suggestions | Inline under an input: "Suggested: … (from your brief / from <past assessment>)" + **Use**. Based **only** on (1) the AI's reading of this brief and (2) the faculty's criteria in their past assessments. **No suggestion → nothing shown** |
| Source of truth | A **guided interview** after the rubric: overall project understanding, then per criterion: what excellent / average / weak looks like, must-haves, common mistakes, what to ignore. Short, one screen per criterion, skippable. **Frozen at publish** (versioned) |
| Changes after publish | Locked. Only upheld grievances add **clarifications** (new version); affected projects can be re-evaluated. Each evaluation records the version it used |
| Teams | **Per assessment:** individual or team (M3 team forming kept) |
| Evaluation engine | **One isolated job per project; per criterion.** Each prompt contains only that criterion's frozen source of truth + this project's text, never another project. Score with **quoted evidence**. Second model cross-checks; **gap > 1 point → faculty review**. Names, gender, IDs stripped before any AI call. Re-reads the source of truth on every project (no shared context across a batch) |
| Contribution | Who did what = **claims (M3) + Git commits/files changed per member**, with AI notes per member |
| Similarity | The **only** cross-project step. Matches shown side by side. **Auto-penalty** applied above a threshold (see open point 1) |
| Ranking | Ranked table (rank, team/student, total, per-criterion scores, similarity flag, confidence) → click for per-criterion reasoning, evidence, who did what, similarity matches. Faculty can adjust a score with a reason (audited) |
| Release | Faculty click **Publish results** for the batch; students see nothing before. After publish, faculty only review **grieved** scores (and cross-check reds). *Changes CLAUDE.md non-negotiables 1–2: AI scores are published in bulk by faculty; per-case approval only for grievances and red cases* |
| Grievances → learning | Student raises on a criterion's reasoning → faculty uphold/reject with a note → upheld ruling becomes a **clarification** in that assessment's source of truth (re-evaluate that project) and a **suggestion source** for similar future assessments. No model training on student data |
| Viva | **Later.** Faculty settings for window (default: opens 24 h after submission, 48 h long) and weight can wait with it |
| Run on | **Local demo, Gemini free key, seeded demo data only** (`GEMINI_API_KEY` in `server/.env.local`) |

## Build order (each end to end → Playwright → commit)

| # | Feature | Notes |
|---|---|---|
| 0 | **Finish M3** | Restyle dark, Playwright M0–M3, commit |
| 1 | Dark-only theme | Remove light tokens and theme switch |
| 2 | Student template + faculty batch upload | .xlsx template download; upload → validate rows → create batch + students → welcome emails |
| 3 | Student views → 2 | *Live projects* (brief, team, submit, receipt in one page) and *Grades* |
| 4 | `AiService` | Gemini Flash + Pro, JSON-schema output, PII stripping, a fake model for tests, call log |
| 5 | Create from document | Upload template/brief → extract text → fill fields with "please check" marks |
| 6 | Inline AI suggestions | Per input; sources: this brief + faculty's past assessments; hidden when empty |
| 7 | Source-of-truth interview | New builder step; frozen and versioned at publish |
| 8 | Text extraction | PDF/DOCX/PPTX + repo README/code at pinned commit; Git commits per member |
| 9 | Evaluation jobs | Per project × criterion, two models, evidence, red on > 1 point gap; idempotent pg-boss jobs; progress bar for 130–500 projects |
| 10 | Batch similarity + penalty | Shingling/MinHash across the batch, starter files excluded |
| 11 | Faculty Results page | Ranking, drill-down, adjust with reason, Publish results |
| 12 | Student Grades + grievances | Result with reasoning; raise grievance per criterion; faculty rule → clarification → re-evaluate |

Every endpoint: Zod + role/scope guard; grades, source of truth and rulings audited.

## Open points (assumed unless you change them)
1. **Similarity penalty:** faculty set a threshold and penalty when creating the assessment (with an AI suggestion). Default: above 40% matching text, take 20% off the total. Faculty can remove a penalty with a reason.
2. **Free-tier limits:** Gemini free keys are rate-limited. 2 models × ~6 criteria × 130 projects ≈ 1,500 calls. Tomorrow's demo uses a seeded batch of about 20 projects; the job queue throttles to stay under the limit.
3. **CLAUDE.md** non-negotiables 1–2 will be reworded to the release rule above once you approve this plan.

## As built (2 Dec 2026, evening)

| # | Status | Notes |
|---|---|---|
| 0 Finish M3 | Code done, API-tested (36 checks) | Browser suite waits for a web-server rebuild |
| 1 Dark only | Done | `data-px="dark"` fixed on `<html>`; toggles removed |
| 2 Batch upload | Done | My courses → "+ Add a batch": template download (.xlsx), check rows, import into a new section, welcome emails. Gender stored, never sent to the AI. Runs in the request (fine for ~150 rows; move to a job for larger files) |
| 3 Student views | Partly | Nav is now **Live projects** + **Grades**. Project brief and submit are still two pages linked by one button; merging them into one stepper page is a follow-up |
| 4 AiService | Done | Gemini structured JSON, temperature 0, concurrency 2 + 4.5 s spacing, retries, `ai_calls` log (no student text). **Offline stand-in** when `GEMINI_API_KEY` is empty |
| 5 Create from document | Done | Our Word template (`client/public/templates/projx-assessment-template.docx`, built by `server/scripts/make-templates.ts`) is parsed exactly; other briefs go to the AI when a key is set, else into the brief. From the Create dialog or "Fill from a document" on a draft |
| 6 Suggestions | Done | `GET /assessments/:id/suggestions`: past assessments by this faculty (team size, weight, late policy, similarity, criteria, guides of same-named criteria, upheld-grievance rulings) + the brief (AI). Shown as "Suggested: … (source) Use"; nothing when empty |
| 7 Source of truth | Done | Builder step 3 "How you’ll judge it"; summary required to publish; frozen as v1 at publish; locked afterwards |
| 8 Extraction | Done | PDF, DOCX, PPTX, XLSX, ZIP, code; repo README + 12 largest code files at the pinned commit; Git commits per author |
| 9 Evaluation | Done | `eval.project` job per project; per criterion × 2 models; names/emails/IDs replaced by "Member A/B"; **evidence quotes not found verbatim in the text are dropped**; >1 mark gap, or a mark with no evidence → "Check". Faculty adjustments carry over to re-evaluations |
| 10 Similarity | Done | 8-word shingles, overlap vs the smaller project, starter files excluded; auto-penalty above the threshold |
| 11 Results page | Done | `/faculty/assessments/:id/results`: run, progress, ranking, "Why?" drawer (reasons, evidence, both model marks, who did what, matches, your standard), change a mark with a reason, Publish results |
| 12 Grades + grievances | Done | `/student/grades`; grievance per criterion; faculty Uphold (with a clarification → source of truth v+1 → re-evaluate) or Don’t uphold |


### Faculty dashboard and course settings (4 Dec 2026)

| Feature | Status | Notes |
|---|---|---|
| F-RPT-06 Faculty dashboard | Done, e2e-tested | `/faculty` replaces "My courses": clickable tiles (students, submissions, AI marked, ready to publish, grievances), Needs you, project status by stage, AI evaluations (model agreement, Check), students by section and who hasn't submitted. Top-bar course switcher (`?course=`, remembered) drives Dashboard, Assessments (`?stage=` chips) and Reports (`?tab=`); Insights opens on `?tab=ai`. APIs take `?courseId=` (scope-checked) |
| F-GRADE results view (row 11 follow-up) | Done, e2e-tested | `/faculty/assessments/:id/results`: ranking is a colour-coded heatmap (dashed = models disagree, * = changed by you) with search, filters (Check, Grievance, Late, Copying, Re-evaluating) and sorting by any column; full criterion names. Clicking a project opens its profile in the slider: final mark bar with penalties, why it is "Check", team members with roll numbers, claimed parts and commit share, then each criterion as a mark bar with Model A/B markers and a one-line reason; criteria that need a look open by themselves. Marks are changed and grievances decided inline; ‹ Prev / Next › and ←/→ step through the table's order |
| F-PROG-12 Faculty course settings | Done, e2e-tested | `/faculty/settings`: Courses (edit name/credits, archive/restore, or delete permanently by typing the code), Course outcomes, Students. Faculty cannot create courses. Archived courses leave faculty views; admin sees "Archived by faculty". Migration `20261204120000_course_archive` |

### UI redesign to the reference screens (4 Dec 2026, later)

| Feature | Status | Notes |
|---|---|---|
| F-STU-01 Student home | Done, e2e-tested | `/student`: greeting, To do / Being evaluated / Results out tiles, tabs (To do, Submitted, Results) with sort, one card per project with steps (Submit → AI evaluation → Results), progress, countdown and next action; right rail with next due, a calendar of due dates and quick links to `/student/help` |
| F-STU-02 Student assessments board | Done | `/student/assessments`: every project as a Kanban (To do · In progress · Submitted) or a list (`?view=list`), with search, course and status filters and a ⋯ menu. "In progress" shows the share of required items uploaded (API `progress.complete`) |
| F-STU-03 Student grades | Done, e2e-tested | `/student/grades`: overall grade ring (mean of published marks out of 10), Projects / Evaluated / Pending, project table with grade pills, grade trend and distribution. Marks show only after faculty publish (API unchanged) |
| F-RPT-06 Faculty dashboard (revised) | Done, e2e-tested | "Needs you" moved off the dashboard into the bell (Needs your attention section, counted in the badge). Dashboard: tiles, project status donut, AI evaluations, course-wise students, your courses |
| Faculty Assessments, Reports, Settings restyle | Done, e2e-tested | Assessments as rows (icon, course, mode · due, submitted bar, average, status, open, ⋯) or grid, with search, course and type filters; Reports with KPI tiles and a grouped bar chart (average and pass rate per assessment); Settings with icon tabs and course cards |

Changed rule (4 Dec 2026): faculty set course outcomes directly. Saves are approved at once, with no programme-admin approval; "Confirm" clears any left "proposed". Faculty owning a course may archive or permanently delete it.

Changed rule: CLAUDE.md non-negotiables 1–2 now describe batch publish + grievance review. Course outcomes are required on rubric criteria only when the course has approved outcomes.
