# Design principles

ProjX follows the Deloitte house language: light-first in the approved prototype, with the Provenance palette as dark mode. These principles take priority over personal taste.

1. **Faculty decide, the platform prepares.** Every AI output (score, flag, transcript summary) is a *draft* and is labelled that way ("Draft score, AI"). Approve and Publish belong to faculty only and are never automated.
2. **Proof, not claims.** Every score, flag and status shows where it came from and who confirmed it: "Similarity 12%, batch check, 14 Mar 10:02". "Graded by Prof. R. Menon, 15 Mar". A proof clip sits next to the score it supports.
3. **One next step.** Each screen has one primary (lime) action and says what happens next. For example, a student's home always answers "What should I do now?"
4. **Green leads, sparingly.** Use one lime accent per screen, only for the main action, the active state and success. Red and amber are kept for integrity and deadlines.
5. **Status is always a word.** Integrity lights and status pills always pair colour with text and a number ("Flagged · Similarity 41%"), never colour alone.
6. **Students see nothing until faculty publish.** Before grades are published, a student's screens show progress and receipts, never scores, flags or AI notes. Anything shown only to staff is labelled "Staff only".
7. **Calm under pressure.** The viva room and submission screens are minimal: no timers flashing red, a reassuring line about reconnecting, and a practice viva available beforehand.
8. **Dense but calm queues.** The grading queue, submission tracker and progress grid are tables with short rows, hairline dividers and clear pills, designed for about 60 seconds per case.
9. **Plain, formal English.** Sentence case, no emoji, no exclamation marks. Name actions by what the person does: "Start viva", "Approve and next", "Raise an appeal". Use Indian sample data (Ananya Sharma, `PRJ-2026-0042`).
10. **Every number explains itself.** KPIs and lights have an "i" or "About this" explanation, and disabled actions say why ("Publish is off: 3 cases still need review").
11. **Same system on web and mobile.** Mobile reuses the same tokens, wording and statuses. Only the layout changes (bottom tabs, stacked cards, bottom sheets).
