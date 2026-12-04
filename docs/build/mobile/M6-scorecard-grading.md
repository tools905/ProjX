# M6 Mobile: Grading Queue & Evidence Card (Faculty light)

**Features:** F-GRADE-01, 02, 03, F-SCORE-02 to 06 (display), dispute simple resolve (F-SUB-04). Left out: calibration (web only). Bulk approve is included for green cases only.

## Screens
### Queue tab
- Assessment picker at the top (assessments with pending grading). Counters (Red/Amber/Green/Approved).
- List in server priority order: light, name, draft total, flag icons. Filter chips. Pull-to-refresh.
- **Bulk approve green**: "Approve all N green" → confirm sheet → result summary (skipped items with reasons).

### Evidence card (stack, swipe left/right = next/prev)
- Header: name (team member segmented control for team split), integrity light, **Similarity %** and **Authorship %** chips (tap → explanation sheet), late penalty.
- Criteria list: each row shows draft points/level. Tap → bottom sheet with a level picker, rationale, evidence quotes (tap → transcript sheet scrolled to the quote), ▶ proof clips (inline player via `expo-av`, 1x/1.5x). A model disagreement badge shows Flash vs Pro points.
- Sections: Transcript (searchable, tap line to play from there), Integrity summary (M4), Claims & disputes (Uphold / Reassign / Note, simple form).
- Feedback memo: preview + edit (multiline text, markdown shown as plain text, "full editor on web" link).
- Sticky footer: Total, **Approve** and **Approve & next**. A reason prompt when editing more than one level. Haptic feedback on approve.
- TA: footer hidden, read-only banner.

### Appeals (from notification or queue badge)
Read the student's reason + original scores. Respond with: Uphold (opens the criteria editor), Partially uphold, Reject, Grant retake. Response text required.

## Offline
Queue and the last 20 opened cards are cached for reading. Approve/edit are disabled offline (with a banner). Clips that were already played are cached in the file system for the session, then removed.

## Tasks
- [ ] M6-MOB-01 Queue tab with assessment picker, counters, filters
- [ ] M6-MOB-02 Bulk approve green with result summary
- [ ] M6-MOB-03 Evidence card shell with swipe navigation + team split
- [ ] M6-MOB-04 Criterion bottom sheet: level picker, evidence, clips
- [ ] M6-MOB-05 Proof clip player + transcript sync
- [ ] M6-MOB-06 Claims/dispute resolve form
- [ ] M6-MOB-07 Feedback memo edit
- [ ] M6-MOB-08 Approve / approve & next + reason prompt + version conflict alert
- [ ] M6-MOB-09 Appeals detail + respond
- [ ] M6-MOB-10 TA read-only + offline caching rules

## Tests
Maestro: open queue → approve green → next → edit with reason → approve. RNTL for the reason prompt threshold.

## Acceptance criteria
- A green case can be approved in 45 seconds or less on a phone (open → listen to 1 clip → approve & next).
- Version conflict (approved elsewhere) shows a clear alert and refreshes.
