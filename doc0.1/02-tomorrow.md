# 2. What we deliver for the pilot

Status key: ✅ built and tested · 🟡 partly built · ⬜ to build

## Faculty

| What | Status | Notes |
|---|---|---|
| Upload students from our Excel template (name, email, university ID, admission number, gender) | ✅ | Bad rows are shown in plain words before importing. Each student gets a welcome email. |
| Create an assessment from a document (our Word template, or any brief) | ✅ | One upload fills title, dates, team size, weight, late policy, brief, what to submit, rubric and judging answers. |
| Build or edit it by hand in 4 simple steps | ✅ | Basics → Rubric → How you'll judge it → Publish |
| AI suggestions on inputs | ✅ | From the brief and from the faculty member's past assessments. Nothing shows if there is no suggestion. |
| "How you'll judge it": many questions for faculty | ✅ | About the whole project, plus 6 questions per criterion. Locked at publish. |
| Run the AI evaluation | ✅ | One button. Each project marked on its own. |
| See the batch **ranking** with reasons | ✅ | Click any team or student to see why, quotes, who did what, and copying matches. |
| Change a mark (with a reason) | ✅ | The student sees the reason. |
| Publish results to students | ✅ | One button for the batch. |
| Decide grievances (uphold or not) | ✅ | Upheld rulings teach the AI (see the learning loop below). |
| **Download the batch ranking as an Excel sheet** | ✅ | "Download Excel" on the Results page: rank, team or student, members, university IDs, every criterion mark, penalties, copying %, final mark, receipt. |

## Self-learning loop

| What | Status |
|---|---|
| Student raises a grievance on one mark | ✅ |
| Faculty upholds it and writes a clarification | ✅ |
| Clarification is added to the source of truth (new version) | ✅ |
| That project is marked again with the clarification | ✅ |
| Future projects and future assessments use it (shown as a suggestion next time) | ✅ |

## Students

| What | Status |
|---|---|
| Sign in with a one-time code sent to their email | ✅ (real email needs the Gmail setup in [08-setup.md](08-setup.md)) |
| Live projects: see what is due and what to do next | ✅ |
| Form a team, invite, accept, leave | ✅ |
| Submit files, repo link, written answers; claim their parts | ✅ |
| Receipt with proof (fingerprint, time) by email | ✅ |
| **Grades: see their marks, the reason for each mark, and quotes from their own work** | ✅ |
| Raise a grievance on any mark | ✅ |

## Programme manager (oversees everything)

| What | Status |
|---|---|
| See every faculty member: how many students, batches, assessments, submissions | ✅ |
| See grievances per faculty member and per batch (open, upheld, rejected) | ✅ |
| See every batch's ranking | ✅ |
| See the learning loop (every rule the AI learned) | ✅ |
| Download each table, or everything, as Excel | ✅ |

Details in [05-programme-manager.md](05-programme-manager.md).

## Still to do before real students

1. Connect real email (Gmail app password, see [08-setup.md](08-setup.md)).
2. Add the students' email domain (for example `deloitte.com`) to the allowed list.
3. Paid Gemini key.
4. Put it online (Render + Vercel).
