# 06 AI Viva Architecture

A 5 to 8 minute adaptive voice viva, grounded in the student's own submission and the rubric. **LiveKit** carries the audio (WebRTC, turn detection, reconnects). **Gemini Live API** is the examiner. Both web and the Expo mobile app (`@livekit/react-native`) join the same rooms.

## Components
- **API `vivas` module**: creates sessions, enforces attempts and deadlines, records consent, issues LiveKit tokens.
- **Viva agent** (`server/src/worker/src/agent.ts`, LiveKit Agents JS SDK): joins the room as `examiner`, streams audio to and from Gemini Live, writes turns.
- **Planner** (`viva.plan` job): precomputes the question plan before the student ever joins.
- **Room**: `viva_<sessionId>`, max 2 participants, recording through LiveKit Egress (audio-only) to Supabase Storage. Fallback: the agent writes the mixed audio itself.

## Question planning (70/30)
Inputs: extracted text of the submission, the student's `module_claims` (and confirmed or disputed status), rubric criteria with levels, integrity flags (for example a suspicious section or an unverified citation), and assessment `viva_config`.

Output (`viva_plans.questions`): 8 to 12 candidate questions, each tagged with `target` (own|cohesion), `criterion_id`, `module_claim_id`, `difficulty` and `followup_hints`.
- Team: about 70% `own` (the student's claimed modules), about 30% `cohesion` (integration, design choices across modules).
- Individual: 100% own work, spread across criteria by weight.
- Flagged spans get at least one probing question (for example "Walk me through how you derived the figure in section 3.2").
- The examiner asks about 5 to 7 of them and adapts: if an answer is weak or very fluent, it goes deeper or moves on.

## Session sequence
```mermaid
sequenceDiagram
  participant C as Client (web/mobile)
  participant API
  participant LK as LiveKit Cloud
  participant AG as Viva Agent
  participant GL as Gemini Live
  participant DB as Postgres/Storage
  C->>API: POST /vivas (kind=real)
  API->>DB: viva_session (scheduled), check attempts/deadline
  C->>API: POST /vivas/:id/consent, /mic-check
  C->>API: POST /vivas/:id/token
  API->>LK: create room viva_<id> + dispatch agent (metadata: sessionId)
  API-->>C: token (room-scoped, 15 min TTL)
  C->>LK: join (mic on)
  LK->>AG: agent job dispatched
  AG->>DB: load plan, rubric, claims, excerpts
  AG->>GL: open Live session (system instructions + plan, audio in/out, input+output transcription on)
  AG->>C: unscored warm-up question
  loop each turn
    C->>LK: student audio
    LK->>AG: audio frames
    AG->>GL: realtime audio
    GL-->>AG: examiner audio + transcripts
    AG->>LK: examiner audio
    AG->>DB: viva_turns (text, ms offsets, question_id)
    AG-->>C: data channel: current question id, highlight file region (split screen)
  end
  AG->>AG: time budget reached (soft 7 min, hard 8 min)
  AG->>C: closing line, end
  AG->>DB: status=completed, enqueue viva.postprocess
```

## Split-screen room
The left pane shows the student's own file with the region under discussion highlighted (sent over the LiveKit data channel as `{fileId, page|lineRange}`). The right pane shows the examiner avatar, a timer and a live captions toggle. The practice mode shows the transcript by default.

## Reconnect and failure
- LiveKit auto-reconnects ICE. If the student drops, the agent pauses the Gemini session (stops sending audio), pauses the viva timer and starts a 3-min hold timer (BR-20).
- Gemini Live sessions have a duration limit. The agent uses **session resumption handles** and context window compression, and reopens transparently if needed.
- Each drop increments `reconnects`. On return within 3 min the session resumes from the last completed turn. If the hold expires, or `reconnects > 2`, status becomes `interrupted` and faculty may grant a retake (BR-20, BR-22).
- An agent crash triggers a LiveKit job retry. The new agent resumes from the last `viva_turns.seq` and replays a short summary into Gemini.
- Hard failure means status `failed`, the "Processing or viva failed" notification goes out, and the attempt is not counted.

## Transcript and scoring boundary
- Gemini Live input and output transcription produce the turn text. Only **text** goes to `viva.score` ([ADR-005](11-adr/ADR-005-transcript-only-scoring.md)).
- Audio is kept solely for proof clips and disputes, and is deleted after the retention period.

## Proof clip extraction
1. `viva.score` returns evidence per criterion as a list of `turn_id`s plus quote offsets.
2. `viva.clips` maps turns to `started_ms/ended_ms`, pads by 0.5s, caps at 15s, and cuts with ffmpeg (`-ss -t -c:a libopus`) from the stored audio.
3. It stores `proof_clips` and shows them on the scorecard with captions taken from the transcript.

## Modes
| Mode | Scored | Attempts | Notes |
|---|---|---|---|
| real | yes | `viva_config.max_attempts` (default 1 + faculty retake) | after integrity |
| practice | no | 1 per student | generic questions on own file, calm preset voice |
| test | no | unlimited (faculty) | faculty tries a sample file in the builder |

## Cost and limits
About $0.03–0.07 per minute on Gemini Live, plus LiveKit (free 1,000 agent-min/month). An MVP pilot of 150 vivas × 8 min = 1,200 min exceeds the LiveKit free tier, so either stagger the pilot or move to LiveKit Ship before a full batch.

## Additions from the approved prototype (2 Dec 2026)
- **Camera and identity (F-VIVA-09):** the student publishes a video track as well as audio. Before the token is issued, `POST /vivas/:id/identity-check` sends one frame to the `viva.identity` job, which matches it to the ID photo and stores only the result (`viva_identity_checks`). The client shows "Face in frame" during the call. Egress records audio and video for the faculty recording and 15-second clips (the prototype shows video clips); scoring still uses text only (ADR-005). *Open: confirm video recording vs audio-only to control storage cost.*
- **Language (F-VIVA-10):** `viva_sessions.language` is passed to the planner and to Gemini Live (system instruction + speech config) so questions are asked and captioned in that language. The student may answer in that language or English. After the session, `viva.translate` writes `viva_turns.text_en`; `viva.score` receives the English text plus the original and is instructed to score meaning only (BR-42).
- **Text-only mode (F-VIVA-11):** no Gemini Live audio. The agent sends each question as a data-channel message (rendered on screen) and receives typed answers; the same plan and rubric are used; per-question time × (1 + `extra_time_pct`/100). The camera track is still required.
- **Coding question (F-VIVA-12):** a plan item with `type=code` carries the function signature, an example and hidden tests. The client runs tests in a Web Worker sandbox (2-second stop); each run is saved to `viva_code_runs`; the submitted code is inserted into the transcript as a `code` turn so the examiner can follow up. Python/C++ (server-side sandbox) are later.
- **Controls (F-VIVA-13):** repeat (limit from policy, BR-38), help (pauses the viva timer and pages the exam help desk), leave/rejoin until the window closes, and window blur are written to `viva_events` and shown on the faculty viva record. The final "Submit viva" records `honesty_declared_at`.
