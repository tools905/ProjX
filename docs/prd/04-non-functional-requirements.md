# 04 · Non-Functional Requirements (Phase 1)

## Security
- Auth through Supabase Auth (Google/Microsoft OAuth for the MVP, SAML/OIDC SSO at go-live). JWT verified by the NestJS API on every request.
- RBAC in the API (guards per role and scope) **and** Postgres RLS as defence in depth.
- TLS 1.2+. Encryption at rest (Supabase). Private storage buckets with signed URLs (≤ 10 min expiry).
- Append-only audit log for grade, policy, roster, rubric, appeal and role events.
- OWASP ASVS L2 baseline. Rate limits per user and IP. File uploads checked for MIME type, size, zip-bomb ratio and a ClamAV virus scan (ClamAV runs alongside the worker). Prompt-injection guardrails on viva and scoring prompts (submission text is treated as data, never as instructions).
- Secrets in platform env vars, never in the repo. Separate Gemini keys for dev and pilot.
- M8: external security test before pilot users.

## Privacy & compliance (India DPDP Act 2023)
- Explicit, itemised consent before the viva (recording, transcript, AI processing, retention). Consent records are stored.
- Purpose limitation: viva audio is used only for proof clips and is never sent for scoring.
- **Gemini free tier may use data for training, so the MVP uses dummy data only.** Real students only on the paid tier with data-use protections.
- Retention policy set by the Institution Admin (defaults: audio 1 year, transcripts and grades for the accreditation cycle). Deletion jobs run on schedule.
- Data subject requests: export and delete for a student (except records the institution must keep).
- Data residency: Supabase region chosen closest to India (ap-south-1) where available.

## Performance & scale
| Metric | MVP target |
|---|---|
| Web page TTFB / LCP (4G) | < 600 ms / < 2.5 s |
| API p95 (CRUD) | < 300 ms |
| Evidence card load | < 1.5 s |
| Viva voice latency p50 / p95 | < 1 s / < 2 s |
| Integrity batch (150 submissions) | < 30 min |
| Scoring after viva ends | < 5 min per student |
| Concurrent live vivas (MVP) | 20 (bounded by free tiers) |

Scale path from **150 per weekend batch to 500,000+** submissions per term: stateless API and worker scaled horizontally; pg-boss queues partitioned by job type with concurrency limits; Postgres indexes and partitioning on submissions, audit and transcripts; object storage for blobs; MinHash LSH index for similarity so it doesn't do O(n²) comparisons; move to BullMQ/Redis only if queue throughput needs it; paid Supabase/Render/Vercel/LiveKit/Gemini tiers at go-live.

## Availability & reliability
- MVP: best effort on free tiers. Render's free tier has no background workers, so the worker runs inside the API process (`WORKER_IN_PROCESS=true`). Render sleeps after 15 min, so a scheduled keep-alive runs during viva windows. Supabase pauses after a week idle.
- Pilot/go-live target: 99.5% monthly, with the viva window treated as critical.
- Every background job is idempotent, retried with backoff and dead-lettered. Faculty see the "check unavailable" state rather than a silent failure.
- Daily DB backups (Supabase), and storage versioning on submissions.

## Accessibility
- WCAG 2.1 AA on web and mobile: contrast, keyboard navigation (grading shortcuts), screen-reader labels, focus states, touch targets ≥ 44 pt.
- Viva: live captions, an extended-time accommodation (faculty sets it per student), a text-reply fallback for students with speech impairments (P1). A calm voice and an unscored warm-up reduce anxiety.

## Observability
- Structured logs (pino) with request IDs across web → API → worker. Sentry on web, mobile, API and worker.
- Metrics: queue depth, job durations and failures, viva drop/reconnect rate, Gemini tokens and cost per student, model disagreement rate.

## Compatibility
- Testing: Playwright for web E2E, Maestro for mobile E2E (on EAS builds), and a 20-sample human-scored calibration set as a CI gate for AI scoring (target ±1 point on ≥ 85% of criteria).
- Web: last 2 versions of Chrome, Edge, Safari, Firefox. Viva needs WebRTC and mic support.
- Mobile: iOS 15+, Android 9+.

## Cost guardrails (MVP)
- Gemini Flash free tier for development. Pro cross-check budgeted at about ₹5–8 per student at paid rates. Viva about ₹20–50 per 8-minute session.
- Per-submission caps on web-similarity queries and tokens. Web similarity results (Gemini + Google Search grounding) are labelled indicative. Alerts at 80% of free-tier quotas (LiveKit 1,000 agent minutes a month — below the ~1,200 a 150-student batch needs, so LiveKit is paid before the pilot; Supabase 500 MB DB / 1 GB storage).
