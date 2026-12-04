# 7. What is built and tested

Everything below is in the `main` branch.

| Area | Built |
|---|---|
| Foundation | Sign-in with email code, roles (admin, faculty, student), audit log of every change, dark mode |
| Programme admin | Dashboard, term and courses, people, policies, rubric templates, student imports |
| Batches | Faculty upload students from the Excel template; welcome emails |
| Assessments | 3-step builder (Basics with project guidelines + syllabus upload, weightage rubric tied to COs, Publish), create from documents (guidelines PDF + rubric sheet), one fixed team size, publish summary |
| Teams | Create, invite, accept/decline, leave, auto-lock, faculty place students, disputes |
| Submission | Files (checked and fingerprinted), GitHub repo (commit pinned), answers, who built what, own-work ticks, receipts |
| AI marking | Per project, per criterion, two models, hidden identities, checked quotes, copying check with penalty |
| Results | Ranking, Why? panel, change a mark, publish; students see each criterion's weightage, CO, mark and reason, plus CO/PO attainment |
| Grades | Marks, reasons and quotes for students; grievances |
| Learning loop | Upheld grievance → clarification → new version → re-marking → suggestions |
| Reports | Faculty: batch ranking as Excel. Programme manager: Overview (faculty, batches, rankings, grievances, learning loop) with Excel downloads, every download audited |
| Email | Real sending through Gmail (needs the app password, see [08-setup.md](08-setup.md)) |

## How it was tested

- **42 automatic browser tests** (Playwright) covering every journey above, run against a real build with real Gemini marking.
- **Hands-on user testing** in a browser as a faculty member and two students; all issues found were fixed.
- API checks for the whole marking loop.

## To build next

1. A screen for admins to add allowed email domains (today it is done in the database).

## Known limits

- The free Gemini key is slow (1–2 minutes per project) and for demo data only.
- A free Gmail account can send about 500 emails a day.
- The brief and submit pages are still two pages (one page per project is planned).
- AI viva, AI assistant chat and mobile app come after the pilot.
