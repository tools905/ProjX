# 04 · Risks and dependencies

## Client dependencies (dates move day-for-day if late)
| Dependency | Needed by |
|---|---|
| Approval of design files (Day 0) | Before start |
| Demo recording / existing MVP | Before designs |
| Preferred tech stack (else ours) | Before start |
| Accounts: Google AI Studio, Google Cloud project, Vercel, Render, Supabase, LiveKit Cloud; plus Expo/EAS, Apple Developer, Google Play Console for mobile | Before start (store accounts by M8) |
| Dummy data: sample courses, students, rubrics, 20–30 sample submissions | During Phase 1 (by M4) |
| SSO metadata and LMS details | Go-live track |

## Free-tier limits
| Service | Limit | Impact / mitigation |
|---|---|---|
| Vercel Hobby | Non-commercial only | Move to Pro before commercial launch |
| Render free | No background workers; web service sleeps after 15 min, ~1 min wake; 750 h/month | Run the pg-boss worker inside the API process with `WORKER_IN_PROCESS=true` (see [architecture/05](../architecture/05-background-jobs.md)); sleep delays jobs, so keep-alive ping in pilot and a separate paid worker at go-live. Don't use Render free DB (deleted after 30 days) |
| Supabase free | 500 MB DB, 1 GB storage, pauses after 7 days idle | Viva audio fills storage fast: keep only clips + transcript in MVP; weekly activity; Pro at pilot |
| Gemini free tier | Rate limits; data may train Google models | **Dummy data only** on free tier; queue + backoff for rate limits |
| LiveKit Cloud free | 1,000 agent-min/month (~125 vivas at 8 min) | **One pilot batch needs ~1,200 agent-min (150 students × 8 min), above the free cap** — plus practice vivas. Free tier is for dev/testing only; upgrade to a paid LiveKit plan before the pilot batch |
| Gmail API | Daily send limits | Batch digests; switch to transactional provider at scale |

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Viva latency/drops on weak Wi-Fi | M | H | LiveKit reconnect; room holds ≤ 3 min and resumes from last turn; > 2 drops = Interrupted, faculty retake grant (BR-20, BR-22) |
| AI scores inconsistent or biased by accent | M | H | Score transcript only; dual-model cross-check; faculty approve every grade; calibration |
| 7–8 day Phase 1 is tight | H | M | Parallel tracks from Day 3; cut order in [03](03-feature-priority-matrix.md) |
| Gemini model/API changes | M | M | Model names in config; adapter layer in packages/shared |
| Expo native audio issues (LiveKit RN) | M | M | Spike in M0; web viva as fallback |
| App Store review delay | M | L | Pilot via TestFlight / Play internal track |
| Student data privacy (DPDP Act) | M | H | No real data before paid plans + DPA; encryption, retention policy |
| Similarity false positives on starter code | M | M | Starter-file exclusion; faculty decide |
