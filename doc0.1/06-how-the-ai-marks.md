# 6. How the AI marks a project

## The idea

The faculty member is the expert. The AI only applies the faculty member's standard, the same way, to every project, and shows its working.

## The source of truth

When an assessment is published, ProjX saves and **locks** everything the faculty member wrote:
- the brief and what to submit,
- the rubric (criteria and marks),
- "How you'll judge it": the project summary, goals, must-haves, what to ignore, and for each criterion what excellent, average and weak look like, must-haves, common mistakes and what to ignore.

This is **version 1**. It only changes when a grievance is upheld (version 2, 3, …). Every result records which version it used.

## Marking one project

1. **Read the work:** text from PDF, Word, PowerPoint, Excel, ZIP and code files, plus the README and main code files from the repository at the exact commit submitted.
2. **Hide who the students are:** names, emails and IDs are replaced with "Member A", "Member B". Gender is never sent.
3. **One criterion at a time:** the AI gets only that criterion's standard and this one project. **No other project is ever included.**
4. **Two different AI models** mark it separately.
   - If they differ by more than 1 mark → flagged **Check** for the faculty member.
   - Otherwise the mark is the average.
5. **Evidence must be real:** every reason must quote the student's work. ProjX checks each quote word for word against the work and throws away any quote that isn't really there. A mark with no real evidence is flagged **Check**.
6. **Rules the AI follows:** only the faculty standard counts; don't reward length or polish; students praising their own work is not evidence; quote passages that show the criterion itself.
7. Late penalty and copying penalty are taken off. Faculty changes always win.

## When marking happens

- **At the deadline, automatically.** Until then students can replace their work (once), so the AI marks the final version.
- **Late submissions** (after the deadline, inside the late window) are marked straight away.
- Faculty can also press **Run AI evaluation** earlier.
- **At most 3 projects are marked at the same time** (`EVAL_MAX_PARALLEL`); the rest wait in a queue. Students see "starts at the deadline", then their place in the queue, then the percentage done. Faculty see how many are evaluating, waiting and done.

## The only step that compares projects: copying

After all projects are marked, ProjX compares the text of every pair of projects (ignoring starter files the faculty gave out). Matching passages are shown side by side. Above the faculty's threshold, the faculty's penalty is taken off automatically. The faculty member can still change it.

## Why this keeps marking fair for 130–500 projects

- Each project is its own job, so one project can never influence another.
- The standard is read fresh for every criterion of every project.
- Two models check each other.
- Quotes are checked against the real text, so the AI can't invent evidence.
- Names and IDs are hidden.

## The self-learning loop

1. A student says a reason looks wrong (grievance).
2. The faculty member reads it. If they agree, they write a **clarification**, for example "Citations listed in an appendix count as citing sources."
3. The clarification is added to the source of truth as a new version.
4. That project is marked again using it.
5. From then on, every project marked on this assessment uses it, and it is **suggested** the next time the faculty member creates a similar assessment.

The AI model itself is never trained on student data. It "learns" because the faculty-approved rules it reads keep getting better.

## Speed and cost (free key)

About 10–15 seconds per project (3 criteria) on the free Gemini key: thinking is set to minimal, criteria run in parallel, each model is paced separately, flaky errors retry at once, and the summary comes with the first criterion's answer. A paid key is needed for real data and for big batches.
