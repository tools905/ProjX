# 1. Our direction, and how it changed

## Where we started

ProjX began as a full university platform ("Assessment Studio"):
- programme admins set up terms, courses, sections and course outcomes (CO-PO mapping),
- faculty build assessments and rubrics,
- students form teams and submit,
- integrity checks (similarity, citations),
- an **AI voice viva** where each student explains their own work,
- AI scoring, faculty grading, appeals and accreditation reports.

We built the foundation (sign-in, roles, audit log), programme setup, the assessment builder, and teams and submission.

## Change 1: AI configured by faculty

Ananya made the core idea clearer:

> The viva and the projects are evaluated by AI, based on what the faculty member configures.

So faculty must be able to tell the AI exactly what to look for. Students should see a simple journey: their project, their team, submit, results.

## Change 2: the internal capstone pilot (2 December 2026)

From the call notes and Ananya's direction:

- **First build a production-ready app for internal use**: AI marking of capstone projects for **Deloitte's AI workshops**. Universities come later.
- **Focus on the faculty and student pages.** The programme admin stays as built, and now gets an oversight view.
- **Course outcomes (CO-PO) are "nice to have"**, not required.
- **The viva is moved to later.** The pilot marks the submitted work only.
- **Dark mode only.**
- **Students see two pages:** *Live projects* (submit) and *Grades*.
- **Faculty upload students** from an Excel template we give them. Students get a welcome email and sign in with a one-time code.
- **Faculty can create an assessment from a document.** They upload our Word template (or any brief) and every field fills in with one click. Or they build it by hand.
- **AI suggestions on each input**, based **only** on (1) how the AI reads this project brief and (2) how this faculty member set up their past projects. If there is no suggestion, nothing shows.
- **Ask faculty as many questions as possible** about how they will judge the project. Those answers are the **source of truth**. The AI marks only against them.
- **No bias and no made-up answers when marking 130–500 projects:**
  - every project is marked **on its own**, never compared with another,
  - the AI reads the source of truth again for every project,
  - the **only** step that looks at all projects together is the copying (similarity) check.
- **Faculty see the batch ranked.** Clicking a team or student shows who did which part, and why the AI gave each mark.
- **Grievances feed a self-learning loop.** If a reason looks wrong, the student raises a grievance. When the faculty member agrees, the ruling becomes a clarification the AI follows from then on.
- **Faculty publish results for the whole batch.** After that, faculty only review grievances and flagged projects.

## Decisions we made together

| Topic | Decision |
|---|---|
| Teams | Set per assessment: individual or team. Students form their own teams; faculty place students left without one. |
| Who did what | Each member claims the parts they built. Teammates can confirm or dispute. We also count Git commits per member. |
| Two AI models | Every criterion is marked by two models. If they differ by more than 1 mark, the project is flagged "Check". |
| Copying | Matching text between projects is shown side by side. Above the faculty's threshold (default 40%), a penalty (default 20%) is taken off automatically. Faculty can still change it. |
| Release | Students see nothing until the faculty member publishes. |
| Source of truth | Locked at publish. Only upheld grievances change it, as a new version. |
| AI provider | Google Gemini. Free key for demo data only; a paid key before real student data. |
| Email | Real emails (sign-in codes, welcome, receipts, results) through a Gmail account using an app password. |
| Hosting | Web app on Vercel, API on Render, database and sign-in on Supabase. |

## What comes after the pilot

- AI viva (voice, in the student's language, with a time limit set by faculty)
- An AI assistant faculty can chat with to set up and monitor assessments
- Mobile app
- University features again: course outcomes, accreditation reports
