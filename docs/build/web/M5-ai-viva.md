# M5 Web: AI Viva Room

**Features:** F-VIVA-03 to 08.

## Student flow `/student/assessments/[id]/viva`
1. **Viva lobby**: status (unlocked/locked + why), deadline countdown, attempts left, "Try a practice viva" (if enabled and unused), "Start viva".
2. **Consent**: plain-language explanation (what is recorded, transcript-based scoring, who sees it, retention). Checkbox + "I agree". Consent version stored.
3. **Device check**: browser support check (WebRTC, getUserMedia). Mic permission prompt with recovery help if denied (per-browser instructions). Mic picker, live level meter, "Say: 'My project is about…'" with local test playback. Network check (LiveKit connection test: RTT, packet loss, with a warning if poor). Headphones recommended.
4. **Warm-up**: the agent asks an unscored question. A "This is not scored" badge is shown.
5. **Viva room (split screen)**:
   - Left: **their own work** viewer (PDF/code) that auto-scrolls to the chunk the current question refers to (from the `question_id` → `grounding_chunk_ids` data message). Student can scroll freely.
   - Right: agent avatar with speaking indicator, **live transcript** (both sides, auto-scroll, toggle hide), timer (elapsed / target), mic mute (with warning), "Repeat question" (sends a data message to the agent), "End viva" (confirm dialog if under the min duration).
   - Connection banner: Reconnecting… (LiveKit events) → after 30 seconds call `/resume` → "Reconnected, continuing". The room holds for 3 minutes; after that, or on a third drop, show the Interrupted state (BR-20).
   - Visibility tracking: `visibilitychange` → event batch (informational, no auto-penalty).
6. **Completion**: "Viva complete. Your faculty will review and publish results." Duration shown. No scores.

Practice mode: same room, "Practice: not scored" banner, calm voice preset, generic questions, transcript downloadable afterwards.

## Faculty
- **Test mode** (from M2 viva step): the same room component with `kind=test`, plus a debug side panel (planned questions, which question is active, grounding chunks).
- **Retakes**: from the tracker or an appeal → "Grant retake" dialog (reason, expiry date).
- Viva status column in the tracker: not started / in progress / interrupted / completed, plus reconnect count.

## Tech
- `@livekit/components-react` + `livekit-client`. Audio-only room. `RoomAudioRenderer`. Data channel for question IDs and repeat requests.
- Transcript comes from the agent through LiveKit text streams (`lk.transcription`), and the server keeps the stored copy.
- Hook `useVivaSession(submissionId)` wraps the state machine: lobby → consent → check → warmup → live → (reconnecting) → done | failed. Each transition is shown in its own UI.
- Wake Lock API to stop the screen sleeping on laptops/tablets.

## Errors
Mic denied, no supported browser (show supported list), agent didn't join within 15 seconds (auto-retry once, then "Try again" + notify), session interrupted (explains retake process, BR-20/BR-22).

## Tasks
- [ ] M5-WEB-01 Lobby with eligibility states
- [ ] M5-WEB-02 Consent screen (versioned copy from CMS/i18n)
- [ ] M5-WEB-03 Device + network check
- [ ] M5-WEB-04 `useVivaSession` state machine (xstate or reducer) + unit tests for every transition
- [ ] M5-WEB-05 Split-screen room: document viewer with auto-scroll + transcript + controls
- [ ] M5-WEB-06 Reconnect banner + resume flow
- [ ] M5-WEB-07 Completion + practice mode variant
- [ ] M5-WEB-08 Faculty test mode with debug panel
- [ ] M5-WEB-09 Retake dialog + tracker viva column

## Tests
- Playwright with fake media (`--use-fake-device-for-media-stream`) against a stub agent: full flow to completion; offline 20s → resume.
- Manual matrix: Chrome, Edge, Firefox, Safari (macOS); poor network (Chrome throttling 3G).

## Acceptance criteria
- Device check to live viva in under 90 seconds for a first-time student.
- Transcript lag < 1.5s from speech end.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Viva check page (W-STU-07): language select, Voice / Text only segmented control (Text only disabled without accommodation; "Request text-only" link opens the grievance form), fairness note, Camera / Microphone / Identity checks, consent checkbox, Join disabled until ready.
- Briefing and warm-up stages; question loop with captions (original + English line), per-question countdown, Done answering / typing box, Repeat (count), CC, Help modal (pauses timer), Leave modal, side panel Your work / Transcript.
- Coding question (W-STU-11): editor with gutter, Run tests (Web Worker, 2 s), console Pass/Fail, Submit code.
- Review and submit page with honesty checkbox; done page.
- Faculty builder step 3: languages (read-only chips), accommodation note, Require camera and face match, Run test viva modal.
- Student profile accommodations card (F-ACC-01): toggle + extra time select.
