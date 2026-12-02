# M6 Web: Evidence Card & Grading Queue

**Features:** F-SCORE-01 to 07 (display), F-GRADE-01 to 06.

## Queue tab `/faculty/assessments/[id]` → Queue
- Header counters: Red · Amber · Green · Approved · Disputes · Appeals. "All vivas done" banner when ready.
- List ordered by server priority: light, student/team, draft total, flags (model disagreement, dispute, citations, late), status. Filters by light/status/flag, and search.
- **Bulk approve green**: select all green → confirm dialog with count → result toast with skipped items and reasons.
- TA: list + cards read-only, approve buttons hidden.

## Evidence card `/faculty/assessments/[id]/queue/[scorecardId]`
Layout aimed at a 60-second review:
- **Top bar**: student (or team member tabs for team split), integrity light + two-part traffic lights (**Similarity %** and **Oral authorship confidence %**), late penalty, prev/next, keyboard hints.
- **Criteria panel**: for each criterion, draft points (stepper / level radio), the Flash vs Pro points shown when they disagree (red outline), rationale, evidence quotes (click → jumps to the doc or transcript location), ▶ **15-second proof clip** buttons (inline audio player with waveform, playback speed).
- **Right tabs**: Transcript (search, click a line to play audio from that time), Document (viewer with highlighted evidence spans), Integrity (M4 panel), Contribution & claims (dispute resolution: Uphold claim / Reassign / Note).
- **Feedback memo** editor (draft prefilled, markdown, reset to draft).
- **Footer**: total (draft → final), "Approve" (A), "Approve & next" (Shift+A), "Save" (S). Editing more than one level asks for a short reason inline.
- Keyboard: J/K next/prev, 1 to 9 select level on the focused criterion, Space plays the focused clip.
- Conflict: if the version changed (another grader), show a merge prompt.

## Calibration `/faculty/assessments/[id]/calibration`
Pick 3 to 5 samples (or random). Blind grading view (AI scores hidden). Results: agreement table per criterion, exact/±1 %, κ, with suggestions ("AI scores 'Design rationale' 1 point higher than you on average").

## Components
`QueueTable`, `BulkApproveDialog`, `EvidenceCard`, `CriterionScoreRow`, `ModelDisagreementBadge`, `ProofClipPlayer`, `TranscriptPane`, `DocumentEvidenceViewer`, `AuthorshipGauge`, `TeamSplitTabs`, `DisputeResolver`, `FeedbackEditor`, `CalibrationRunner`.

## Tasks
- [ ] M6-WEB-01 Queue table with priority sort, filters, counters
- [ ] M6-WEB-02 Bulk approve flow with partial-failure reporting
- [ ] M6-WEB-03 Evidence card layout + top bar + team split tabs
- [ ] M6-WEB-04 Criterion scoring rows with disagreement display + reason prompt
- [ ] M6-WEB-05 Proof clip player + transcript-audio sync
- [ ] M6-WEB-06 Document evidence highlighting
- [ ] M6-WEB-07 Dispute resolver
- [ ] M6-WEB-08 Feedback memo editor
- [ ] M6-WEB-09 Keyboard shortcuts + help overlay (?)
- [ ] M6-WEB-10 Optimistic save + version conflict handling
- [ ] M6-WEB-11 Calibration screens
- [ ] M6-WEB-12 TA read-only mode

## Tests
Playwright: approve a green case with the keyboard only; edit a red case with a reason; bulk approve with one item changed under it (server returns skipped). Time-on-task test with 5 internal faculty testers: median ≤ 60s for green cases.

## Acceptance criteria
- Clean case: open → listen to 1 clip → approve in 60 seconds or less.
- Every number on the card links to its evidence.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Queue (W-FAC-06): KPIs, segmented progress, tabs, search, filters (status, integrity), sort, lane row colours, bulk bar (approve selected skips red/amber with a message).
- Evidence card: viva moments with "Watch a flagged clip to unlock Approve" (BR-39), viva record with mode/language chips and original + translation, editable per-criterion scores, Approve <total>, Ask a follow-up, Integrity committee.
- Student profile (W-FAC-02a, F-GRADE-07): facts, CO bars, integrity history, private note, Message modal, Ask to resubmit.
