# ProjX — document 0.1

**Date:** 3 December 2026
**What this is:** a plain-English guide to what ProjX is now, why we changed direction, what is built, how it looks, and what we deliver for the pilot.

## ProjX in one paragraph

ProjX marks capstone projects with AI, fairly and with proof. A faculty member explains how they will judge a project. That explanation is saved and locked. Students submit their work. The AI marks every project **on its own**, only against what the faculty member wrote, and gives a reason and a quote from the student's work for every mark. The faculty member sees the whole batch ranked, checks anything that looks wrong, and publishes. Students see their marks and the reasons. If a reason looks wrong, they raise a grievance. When the faculty member agrees, their ruling is added to the rules, and the AI uses it from then on. That is how the system learns from its mistakes.

## The files

| File | What it covers |
|---|---|
| [01-direction.md](01-direction.md) | How the idea changed, and the decisions we made along the way |
| [02-tomorrow.md](02-tomorrow.md) | Exactly what we deliver for the pilot, and what is done or still to build |
| [03-faculty.md](03-faculty.md) | The faculty journey, step by step, with screenshots |
| [04-student.md](04-student.md) | The student journey, step by step, with screenshots |
| [05-programme-manager.md](05-programme-manager.md) | What the programme manager oversees and downloads |
| [06-how-the-ai-marks.md](06-how-the-ai-marks.md) | How marking works, how we stop bias and made-up answers, and the learning loop |
| [07-status.md](07-status.md) | Everything built so far, what is tested, and known gaps |
| [08-setup.md](08-setup.md) | Email to real students, AI key, and putting it online (Render + Vercel) |
| [screens/](screens/) | Real screenshots from the app (demo data) |

## Words we use

| Word | Meaning |
|---|---|
| **Batch** | A group of students (for example "AI Workshop – January cohort"). Uploaded from an Excel sheet. |
| **Assessment / project** | One piece of work students submit (for example "GenAI Customer Support Assistant"). |
| **Rubric** | The list of criteria and marks (for example "Retrieval design – 3 marks"). |
| **Source of truth** | Everything the faculty member wrote about how to judge the project. The AI marks only against this. It is locked when the assessment is published. |
| **Clarification** | A rule added to the source of truth when a faculty member agrees with a student's grievance. |
| **Grievance** | A student saying "this reason looks wrong" about one mark. |
| **Check** | A flag on a project the faculty member should look at: the two AI models disagreed, a mark has no evidence, or the project looks copied. |
