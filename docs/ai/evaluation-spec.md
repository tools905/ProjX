# AI evaluation: spec

**Status:** working end to end in the pilot. Tested in the browser on 8 Dec 2026 (create → publish → submit → AI marks → faculty publish → grievance → re-mark).
**Code:** `server/src/evaluation/evaluation.service.ts` (marking), `truth.service.ts` (source of truth), `results.controller.ts` (faculty actions), `server/src/ai/ai.service.ts` (model calls).

## 1. What it must do (non-negotiables)

1. Mark each project **only** against the faculty's frozen source of truth (rubric, course outcomes, guidelines, syllabus, clarifications), at a fixed version.
2. Mark each project **on its own**. No other project's text is ever in a prompt. Similarity is the only cross-project step.
3. **Two models** mark every criterion. If they differ by more than 1 mark on any criterion, it is flagged red ("Check"). Otherwise the final mark is their average (BR-24).
4. Every mark has a written reason and **verbatim quotes** from the student's work. Quotes that are not really in the work are thrown away.
5. Students see **no marks** until faculty publish. This is enforced in the API, not only the UI.
6. **Faculty changes always win.** A faculty adjustment carries over to later re-marks. An upheld grievance becomes a clarification in a new source-of-truth version and never lowers a mark.
7. Marking runs as a **pg-boss job** that is idempotent and safe to retry.
8. No real student data on the free tier of Gemini. Names, emails and roll numbers are replaced with "Member A/B" before any AI sees the text.

## 2. How it works today

```
publish ──► source of truth v1 frozen
submit  ──► eval.project job
              1. extract text from files / repo (cached per version)
              2. run link checks + sandbox runner on submitted links
              3. anonymise, build PROJECT TEXT (max 120k chars)
              4. marking guide ("digest") written once per truth version from guidelines + syllabus
              5. per criterion × model A and B: one JSON call → score, reasoning, evidence
                 (Groq: one call per model covering all criteria, to fit free-tier limits)
              6. keep only real, strong quotes; red if |A−B| > 1; average otherwise
              7. needsReview if any red, a mark without evidence, AI offline, or copying
              8. recompute final = Σ criteria (faculty adjustments win) − late − copying penalty
            ──► integrity.check job (citations, web, code similarity)
all done ──► eval.similarity job (8-word shingles across the batch)
```

Models (`server/src/env.ts`): Gemini A `gemini-3.5-flash-lite`, B `gemini-3.1-flash-lite`, fallback `gemini-flash-lite-latest`. Groq A `llama-3.3-70b-versatile`, B `openai/gpt-oss-120b`. Temperature 0 and JSON schema output on both.

## 3. Changes made on 7–8 Dec 2026 (uncommitted at the time of writing)

| Change | Why | File |
|---|---|---|
| When a Gemini model is down and a Groq key is set, that slot moves to **its own** Groq model | Under Gemini "high demand" both slots fell back to the same model, so the cross-check compared a model with itself | `server/src/ai/ai.service.ts` |
| The title faculty type when creating is kept; the document's title is used only if they left it blank | Faculty input was overwritten by the uploaded brief | `server/src/evaluation/setup.controller.ts` |
| A guidelines + syllabus marking guide replaced keyword scoring | Keyword matching rewarded projects that repeated rubric words | `evaluation.service.ts` (from commit e6d8256 onward) |

## 4. Known gaps (to build)

Full audit with evidence: [ideation-ai-improvement.md](ideation-ai-improvement.md). The most important:

1. **No measurement.** There is no golden set of faculty-marked projects and no harness that reports agreement (QWK, MAE per criterion). We cannot say whether a change made marking better or worse.
2. **No record of how a mark was made.** The model IDs, prompt version and fallback used are not stored with each score. `ai_calls` logs them but is not linked to the evaluation.
3. **Copying changes the mark automatically.** Above the threshold, 20% comes off the total (`evaluation.service.ts:556`). The UI also says "these checks never change a mark on their own". Decide which is right. The design brief says integrity suspicion should stay out of marks.
4. **Cut text is not reported.** Long projects are shortened (`fairClip`, then a hard cut at 120k chars, line 322). Unreadable files become a placeholder line. Faculty are not told.
5. **Weak prompt-injection handling.** Project text sits between delimiters but is not marked as untrusted, and nothing flags an attempt.
6. **Groq marks all criteria in one call**, so one criterion can influence another (line 337).
7. **Escalation is narrow.** Only red, no evidence, offline or copying send a project to "Check". Low confidence, near a grade boundary and off-topic do not.
8. **Both Gemini models are Flash-Lite.** The proposal says Flash + Pro. Fine for the free tier; revisit when billing is on.

## 5. Test plan

### 5.1 Automated (must pass before merging an evaluation change)
- `pnpm lint typecheck test` (shared package: 82 unit tests as of 8 Dec).
- Unit tests to add in `server/src/evaluation/`:
  - `fairClip` / `pickPassages`: every file keeps a share; output never exceeds the budget; nothing is picked by keyword.
  - `strongQuote` / `realQuotes`: rejects headings, contents lines, self-praise, the brief copied back, and invented quotes.
  - Cross-check: |A−B| = 1 → not red, mean; |A−B| = 1.5 → red.
  - Grievance re-mark: a lower fresh mark is held at the old mark.
  - Faculty adjustment carries over to a re-mark and wins in `recompute`.
  - AI fallback: with Gemini returning 503, slot A and slot B end on **different** models.
- E2E (Playwright, `client/e2e/pilot-evaluation.spec.ts`, `publish-rules.spec.ts`): publish needs a due date and a section; no score in any student API response before publish.

### 5.2 Manual end-to-end (browser, Playwright MCP, demo accounts, code 123456)
Use dummy data only. Never upload `Capstone_Assessment_Sheet_Batch 4.xlsx`: it has real student names.

| # | Step | Expected |
|---|---|---|
| 1 | Faculty create an assessment from a brief + rubric sheet, type a title | Rubric filled from the sheet; typed title kept |
| 2 | Choose a batch, set a due date, publish | Locked source of truth v1; students emailed (demo domain is skipped) |
| 3 | Student uploads a report | Receipt with SHA-256, "on time", evaluation queued |
| 4 | Restart the API mid-evaluation | Job finishes after restart; no duplicate scores |
| 5 | Student opens grades and calls the student APIs before publish | Only `published: false`; no marks |
| 6 | Faculty open "Why?" | Per criterion: A, B, final, reason, quotes; red where |A−B| > 1; total = sum |
| 7 | Faculty "Accept all & publish" | Student sees marks, reasons, CO/PO attainment; dashboard "Results out" counts it |
| 8 | Student raises a grievance on one criterion; faculty uphold with a clarification | Source of truth v2; only that criterion is re-marked; mark never goes down |
| 9 | Two students submit near-identical text | Similarity match shown; alert email; faculty can clear it |

### 5.3 Quality (once the harness exists)
See section 6 of [ideation-ai-improvement.md](ideation-ai-improvement.md): golden set, adversarial suite, metrics, and the targets to reach before go-live.
