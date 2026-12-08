# AI viva: spec

**Status:** built (F-VIVA-01..03) and covered by Playwright e2e tests that fake the browser's audio. **Not yet tested with a real microphone and camera.** In the 8 Dec browser run the viva was switched off for the test assessment, so it was not exercised.
**Code:** `server/src/viva/viva.service.ts`, `viva.controller.ts`, `packages/shared/src/viva.ts`, e2e `client/e2e/phase1-viva-integrity.spec.ts`.

## 1. What it must do (from the proposal and business rules)

1. Consent and a mic check, then one unscored warm-up question.
2. A 5–8 minute spoken viva on the student's **own** work. In a team project, most questions are on the parts that student claimed.
3. Reconnect if the internet drops, without losing what was said.
4. **Score from the transcript text only**, never from the voice, so accent cannot affect the mark.
5. Two models score the transcript. More than 1 point apart → red; otherwise the mean (BR-24).
6. A practice viva: scoring off, calm voice, live transcript, one per student, never shown to faculty (BR-21).
7. Faculty calibration: faculty mark 3–5 sample vivas themselves and see how close the AI is.
8. Faculty can change the viva mark; their change wins.

## 2. How it works today

- A session is created when the student submits. It opens at once and stays open for the faculty's window (default 24 h, one scored attempt). A resubmission replaces any session not yet taken.
- Questions are written by model A from the student's anonymised work and their claimed parts. The faculty's own questions go first.
- The browser gets a **short-lived Gemini Live token** locked to the examiner instructions (`liveToken`), so it never sees the API key.
- The transcript, plus periodic camera snapshots, is saved turn by turn.
- When the window closes, a viva with answers is scored. One never taken is "missed" and scores 0, which faculty can change.
- Scoring (`score()`): both models read the transcript only, give a 0–10 score, an authorship confidence (0–100), a reason, and verbatim quotes. Quotes not in the transcript are dropped.

## 3. Gaps against the proposal

| Gap | Risk | Note |
|---|---|---|
| **No LiveKit.** There is no LiveKit code; the browser talks to Gemini Live directly | HIGH for the pilot | Reconnection on weak Wi-Fi depends on our own code, not LiveKit's. The proposal and the client account request say LiveKit. Either build it in or tell the client it isn't needed yet. |
| Not tested with real audio | HIGH | E2E tests fake the audio. Real speech recognition errors, accents, noise and silences are untested. |
| Authorship score from one transcript | MED | "How confident are you this student did the work" from a short talk can be wrong in both directions. Keep it advisory: show it to faculty, never use it in the mark. |
| Viva questions from one model only | LOW | Model A writes the questions. Fine, but if A is down they come from the fallback. |
| No word error rate (WER) check | MED | If speech recognition is poor for some accents, the "score text only" rule still carries accent bias through bad transcripts. |

## 4. Test plan

### 4.1 Automated (existing, keep green)
`client/e2e/phase1-viva-integrity.spec.ts` covers: viva set up at publish, opens on submit with a practice option, practice separate and unmarked, consent → device check → questions → done, faculty see it and can change the mark, calibration hides the AI mark until faculty mark, reports include viva marks, student sees the viva mark only after publish.

Add:
- Unit: scoring rule (|A−B| > 1 red; mean rounded to 0.5), quotes must be in the transcript, a missed viva scores 0, a practice viva is never scored.
- Unit: reconnect. Turns saved before a drop are kept, and the session resumes, not restarts.

### 4.2 Manual with real audio (before the pilot)
Use a laptop with a mic and camera, on Chrome, with dummy projects only.

| # | Scenario | Expected |
|---|---|---|
| 1 | Normal viva, quiet room | Warm-up, then questions on the student's part; transcript matches what was said; scored after finish |
| 2 | Turn Wi-Fi off for 20 s mid-answer, then on | Reconnects; earlier turns kept; no second attempt used up |
| 3 | Deny mic permission | Clear message; nothing used up |
| 4 | Stay silent for 60 s | Examiner prompts once, then moves on |
| 5 | Two speakers with different accents give the same answers | Marks within 1 point of each other |
| 6 | Answer with generic textbook answers | Low score, low authorship, reason says why |
| 7 | Practice viva | Live transcript shown; no score anywhere; faculty can't see it |
| 8 | Window closes untaken | Marked "missed", 0, faculty can change it |
| 9 | Faculty calibrate 3 vivas | AI mark hidden until faculty mark, then the gap is shown |

### 4.3 Quality targets (once 20+ real-audio vivas exist)
- Word error rate of the transcript by accent group: report it; investigate any group more than 5 points worse.
- AI vs faculty viva mark: mean absolute gap ≤ 1 on 0–10; no systematic gap by accent group.
- Model A vs B agreement: red on fewer than 15% of vivas.
