# M6 Backend: Draft Scorecard & Grading Queue

**Goal:** draft scores backed by evidence, cross-checked by two models, with faculty review taking about 60 seconds per case.
**Features:** F-SCORE-01 Transcript-based scoring, F-SCORE-02 Dual-model cross-check with evidence per criterion, F-SCORE-03 Oral authorship confidence %, F-SCORE-04 15-second proof clips, F-SCORE-05 Team split scores, F-SCORE-06 Draft feedback memo, F-SCORE-07 Faculty calibration, F-GRADE-01 Risk-ordered queue, F-GRADE-02 Evidence card: edit & approve (incl. dispute resolution, F-SUB-04), F-GRADE-03 Bulk approve green, F-GRADE-05 TA mode, F-GRADE-06 Overdue grading. (F-GRADE-04 Publish is in M7.)

## Data model
| Table | Key columns |
|---|---|
| `scorecards` | id, submission_id, user_id, status (`drafting`,`draft`,`needs_review`,`approved`,`published`), model_flash_version, model_pro_version, authorship_pct, disagreement bool, late_penalty_pct, total_draft, total_final, feedback_draft_md, feedback_final_md, approved_by, approved_at, version |
| `criterion_scores` | scorecard_id, criterion_id, flash_points, pro_points, draft_points, final_points, confidence, rationale, evidence jsonb [{type:`transcript`/`document`, ref, quote}], flagged bool |
| `proof_clips` | id, scorecard_id, criterion_id nullable, start_ms, end_ms (≤15s), file_id, label, transcript_excerpt |
| `grade_edits` | scorecard_id, criterion_id, from, to, reason, editor_id, at |
| `calibration_runs` | id, assessment_id, faculty_id, samples jsonb, agreement_metrics jsonb |

## Scoring pipeline (`score.draft`)
1. Input: rubric (levels and descriptors), submission chunks, **viva transcript text only** (never audio, which avoids accent bias), claims, and the integrity report.
2. Run Gemini 3.5 Flash and Gemini 3.1 Pro **separately** with the same structured-output schema: per criterion `{points, level, rationale, evidence:[{source, quote, ref}]}` plus `authorship_signals` and `feedback_memo`. Temperature 0. Evidence quotes must match the source text exactly, which the server checks. If they don't, the step retries once and then flags the criterion.
3. Draft points = mean, rounded to the nearest rubric step (BR-24). `flagged=true` when |flash − pro| > 1 point on any rubric criterion (BR-24). The scorecard is then `needs_review` and red.
4. Authorship confidence %: a weighted blend of (a) how well viva answers about the student's own module match the submission content, (b) depth/specificity scored by the model, (c) the contribution overlap from M4. The formula and its parts are shown to faculty. It is a signal, never an automatic penalty.
5. Proof clips: for each criterion, the model picks up to 2 transcript spans. The server maps them to audio timestamps and cuts clips of up to 15 seconds with ffmpeg in the worker. Clips are stored privately.
6. Team split: each member is scored on their own viva and their own claimed modules. Shared criteria use the team document score. Faculty see a per-member split.
7. Late penalty is applied to the total, never per criterion.

## Queue ordering
`priority = red (100) + disagreement (50) + unresolved dispute (40) + citation not_found (10 each) + amber (20) + late (5)`, then oldest first. Green with no flags = eligible for bulk approve.

## API
| Method | Path | Notes |
|---|---|---|
| GET | `/v1/assessments/:id/queue?light=&status=&cursor=` | faculty + TA (read) |
| GET | `/v1/scorecards/:id` | full evidence card: scores, both model points, evidence, clips (signed URLs), integrity, claims, transcript |
| PATCH | `/v1/scorecards/:id` | edit points/feedback (reason required when change > 1 level), optimistic `version` |
| POST | `/v1/scorecards/:id/approve` | `grade.approve`. Blocks if a dispute is unresolved |
| POST | `/v1/assessments/:id/bulk-approve {scorecardIds}` | only green and unflagged. Server re-checks each |
| POST | `/v1/claims/:id/resolve {decision, note}` | faculty |
| POST | `/v1/scorecards/:id/rescore` | re-run after retake or rubric revision |
| POST | `/v1/assessments/:id/calibration` | pick 3 to 5 samples. Faculty grade blind. Returns agreement (exact, ±1, Cohen's κ) |
| GET | `/v1/assessments/:id/queue/next?after=` | for keyboard and swipe flow |

When every expected viva is complete (or its deadline has passed) → `notify.grading_queue_ready`. Daily 08:00 digest of red cases.

## Tasks
- [ ] M6-BE-01 Tables + DTOs + scoring zod schemas
- [ ] M6-BE-02 Prompt templates in `packages/shared/prompts` (versioned, snapshot-tested)
- [ ] M6-BE-03 Dual-model runner with exact-quote verification + retry + flagging
- [ ] M6-BE-04 Authorship confidence calculation + explanation payload
- [ ] M6-BE-05 Proof clip extraction (ffmpeg in worker Docker image)
- [ ] M6-BE-06 Team split logic
- [ ] M6-BE-07 Queue priority + endpoint + next/prev
- [ ] M6-BE-08 Edit/approve with reason rules, versioning, audit
- [ ] M6-BE-09 Bulk approve with server re-validation
- [ ] M6-BE-10 Dispute resolution
- [ ] M6-BE-11 Calibration runs + metrics
- [ ] M6-BE-12 Grading-ready + red-digest notifications
- [ ] M6-BE-13 Calibration set: 20 seeded submissions with human scores (architecture/07). CI reports AI-vs-human agreement (target ±1 on ≥ 85% of criteria)

## Acceptance criteria
- Every criterion score has at least 1 evidence quote that exists word for word in the transcript or the document.
- A seeded case where the models disagree shows up red at the top of the queue.
- Bulk approve skips anything that turned non-green since the list was loaded, and reports which ones.
- A TA can open evidence cards but gets 403 on approve.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- **Red-case gate (BR-39):** approve on a red scorecard returns 409 `CLIP_NOT_WATCHED` until the faculty member has a `watched_clip` access-log row for a flagged clip.
- Scoring receives `text_en` + original for non-English vivas and is told to score meaning only (BR-42); viva record DTO includes mode, extra time, language, duration and both texts.
- **F-GRADE-07:** `GET /students/:id/profile`, `student_notes` CRUD (faculty only, encrypted), `POST /students/:id/messages`, `POST /submissions/:id/resubmit-request` (7-day deadline, BR-51).
- Light thresholds: similarity green ≤ 20 / amber 21–30 / red > 30; authorship green ≥ 80 / amber 65–79 / red < 65; citations amber at ≥ 2 unverified (BR-13, BR-26).
