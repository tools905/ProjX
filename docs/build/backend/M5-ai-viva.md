# M5 Backend: AI Viva

**Goal:** a 5 to 8 minute voice viva that is fair, grounded in the student's own work, and robust on weak networks. The transcript is the scoring input.
**Features:** F-VIVA-03 Viva unlock & examiner dossier, F-VIVA-04 Pre-viva (consent, mic check, unscored warm-up), F-VIVA-05 Live viva room (70/30 own-part split, live transcript, reconnect/resume per BR-20, recording as proof-clip source), F-VIVA-06 Completion, F-VIVA-07 Practice viva (scoring off, calm voice, 1 per student), F-VIVA-08 Retake granted by faculty, F-VIVA-02 Test mode (from M2).

## Architecture
```
Client (web/mobile)  ──WebRTC──▶  LiveKit Cloud room  ◀──  Viva Agent (server/src/worker, LiveKit Agents Node SDK)
                                                         └─▶ Gemini Live API (bidirectional audio + text transcript)
API: issues room token, creates session, stores events. Worker agent: joins room on dispatch.
```
- The agent runs as a LiveKit Agents worker process inside `server/src/worker` (a separate Render service, `projx-viva-agent`, so it can scale on its own).
- LiveKit handles turn detection, the jitter buffer and reconnection. Gemini Live does speech-to-speech and also returns input and output transcriptions.
- Egress: LiveKit room composite **audio-only** egress to S3-compatible storage (Supabase Storage S3 endpoint), saved as `viva/<sessionId>.ogg`.

## Data model
| Table | Key columns |
|---|---|
| `viva_sessions` | id, submission_id, user_id, kind (`real`,`practice`,`test`,`retake`), status (`created`,`consented`,`warmup`,`live`,`interrupted`,`completed`,`failed`), room_name, started_at, ended_at, duration_s, reconnects, consent_at, consent_version, device jsonb, network_stats jsonb |
| `viva_plans` | session_id, questions jsonb [{id, kind (`own`,`cohesion`,`warmup`), prompt, grounding_chunk_ids[], criterion_ids[]}] |
| `viva_turns` | session_id, seq, speaker (`agent`,`student`), text, t_start_ms, t_end_ms, question_id |
| `viva_events` | session_id, at, type (`disconnect`,`reconnect`,`tab_hidden`,`mic_muted`,`silence_30s`,`time_warning`), data |
| `viva_retakes` | submission_id, user_id, granted_by, reason, expires_at |

## Question planning (before the student joins)
Job `viva.plan` takes the student's claimed modules (M3), chunks (M3), rubric criteria with `scope in (viva, both)`, and the viva config. Gemini 3.1 Pro uses structured output to make 8 to 10 candidate questions: `team_split_own_pct`% about their own modules, the rest about cohesion, each tied to chunk IDs and criteria. Rules: no yes/no questions, no question answerable without the submission, ask for "why/how/what if". Individual work counts the whole submission as "own". The plan is cached. Practice viva uses a different generic plan so real questions are not exposed.

## Agent behaviour (system prompt contract)
- Persona: calm, neutral examiner. Language from config. Do not give hints or say whether an answer is right. Never comment on accent or fluency.
- Flow: greeting → warm-up (unscored, "tell me what your project does in 30 seconds") → planned questions, adapting with up to 1 follow-up per question when the answer is vague → closing.
- Time keeping: a soft warning at `duration_max-1` min, then wrap up. Must reach `duration_min` unless the student ends it.
- Grounding: the agent only has the plan, the relevant chunks and the rubric. Tool `get_chunk(id)` for more context. It never browses.
- Safety: if the student asks for answers, or the content is distressing, the agent stays neutral and the event is flagged.

## Reconnect
- The client keeps its LiveKit token for 15 minutes. On a drop, LiveKit's auto-reconnect tries for 30 seconds. If that fails, the client calls `POST /v1/viva-sessions/:id/resume` → new token for the same room. The agent keeps state and says "We were cut off, let's continue with…".
- BR-20: the room holds for up to 3 minutes (viva timer paused) and resumes from the last completed turn. Each drop increments `reconnects`. If the hold exceeds 3 minutes or `reconnects > 2`, the status becomes `interrupted` and the faculty member can grant a retake (BR-22, max 1). There is no later resume window.
- Partial transcripts are saved on every turn, so nothing is lost.

## API
| Method | Path | Notes |
|---|---|---|
| GET | `/v1/submissions/:id/viva` | eligibility, attempts left, practice available, deadline |
| POST | `/v1/submissions/:id/viva-sessions {kind}` | checks unlock, attempts, deadline. Runs plan if missing |
| POST | `/v1/viva-sessions/:id/consent {version, recordingAccepted}` | required before token |
| POST | `/v1/viva-sessions/:id/token` | LiveKit JWT (room-scoped, 15 min), dispatches agent |
| POST | `/v1/viva-sessions/:id/events` | client telemetry batch |
| POST | `/v1/viva-sessions/:id/resume` | see above |
| POST | `/v1/viva-sessions/:id/end` | student ends early (confirmation required client-side) |
| GET | `/v1/viva-sessions/:id/transcript` | student: live view during session only. Faculty: always |
| POST | `/v1/submissions/:id/viva-retakes` | faculty (`viva.retake`) |

On `completed`, enqueue `viva.finalise` (egress check, transcript cleanup, word timings) → `score.draft` (M6). Practice sessions skip scoring and delete audio after 7 days.

## Tasks
- [ ] M5-BE-01 Tables + DTOs
- [ ] M5-BE-02 LiveKit token service + room naming + agent dispatch
- [ ] M5-BE-03 `viva.plan` job with structured output + plan quality checks (count, split, grounding present)
- [ ] M5-BE-04 Viva agent: LiveKit Agents + Gemini Live plugin, system prompt, warm-up, timing, follow-ups, `get_chunk` tool
- [ ] M5-BE-05 Transcript persistence (input/output transcription events → `viva_turns`)
- [ ] M5-BE-06 Audio egress to storage + `viva.finalise`
- [ ] M5-BE-07 Consent versioning + audit
- [ ] M5-BE-08 Reconnect/resume + interrupted state machine (BR-20) (unit-tested)
- [ ] M5-BE-09 Practice viva + test mode (faculty sample file)
- [ ] M5-BE-10 Retakes
- [ ] M5-BE-11 Notifications: viva unlocked, 24h reminder, viva failed
- [ ] M5-BE-12 Cost & usage meter: minutes per session stored. Alert at 80% of the LiveKit free 1,000 minutes

## Acceptance criteria
- A student completes a 6-minute viva. For team work, about 70% of the questions refer to their claimed module (checked in the transcript).
- Killing the network for 20 seconds mid-viva resumes in the same session with no lost turns.
- Audio and transcript are stored, and the transcript timestamps line up with the audio within ±500ms.
- Practice viva produces no score and uses no attempt.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- **F-VIVA-09 identity check:** `POST /vivas/:id/identity-check` → `viva.identity` job; store result only (`viva_identity_checks`), discard the image (BR-40). Token issue requires `matched` when the assessment requires face match.
- **F-VIVA-10 languages:** `viva_sessions.language`; planner and Gemini Live run in that language; `viva.translate` fills `viva_turns.text_en` before `viva.score`.
- **F-VIVA-11 text-only:** `PUT /vivas/:id/setup {mode}` rejects `text_only` without an active `accommodations` row; agent uses the data channel; per-question time × (1 + extra%).
- **F-VIVA-12 coding question:** plan items of `type=code` with hidden tests; `POST /vivas/:id/code-runs`; code turn added to the transcript (BR-44).
- **F-VIVA-13:** `viva_events` (repeat ≤ policy, help pauses timer, leave/rejoin, blur), `POST /vivas/:id/submit {honesty}`.
- **F-ACC-01:** `accommodations` table + `PUT /students/:id/accommodation` (approver per policy, audited).
- **F-PRIV-01:** `consents` rows per item (recording, face_match required; research optional) with text version (BR-41).
