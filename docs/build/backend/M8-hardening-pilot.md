# M8 Backend: Hardening & Pilot Readiness

**Goal:** make Phase 1 safe, fast and observable enough for a pilot batch of about 150 submissions, and ready to scale.
**Features:** F-AUTH-01 University SSO readiness (SAML/OIDC via Supabase, go-live item), data retention & deletion (BR-37, NFR), cross-cutting NFRs.

## Security
- [ ] M8-BE-01 OWASP API Top 10 review: object-level authorization tests for every `:id` route (an automated "other user's id" test generated from the route list)
- [ ] M8-BE-02 Rate limits per route class (auth, upload, AI-triggering) + abuse alerts
- [ ] M8-BE-03 File safety: MIME sniffing, zip-bomb guard (max ratio 100, max entries 5,000), ClamAV container on worker
- [ ] M8-BE-04 Secrets rotation runbook. Service role key only in api and worker
- [ ] M8-BE-05 PII: encrypted columns checked, logs redacted (pino redact paths), Sentry scrubbing
- [ ] M8-BE-06 Dependency + container scanning in CI (npm audit, Trivy)
- [ ] M8-BE-07 Pen-test checklist + fixes. Security headers on api
- [ ] M8-BE-08 Data retention jobs: practice audio 7 days, viva audio per institution policy (default 1 year), hard-delete user on request with audit tombstone

## Reliability & performance
- [ ] M8-BE-09 pg-boss: dead-letter view + admin retry endpoint, concurrency per queue tuned, `expireIn` per job type
- [ ] M8-BE-10 Gemini: client with timeout, retries with jitter, 429 handling, a circuit breaker, and fallback to Flash-only + flag when Pro is unavailable
- [ ] M8-BE-11 DB: indexes reviewed with `EXPLAIN` on queue, tracker and progress queries. Connection pool limits for Supabase free plan
- [ ] M8-BE-12 Load tests (k6): 150 concurrent students submitting, 30 concurrent vivas, faculty queue p95 < 300ms
- [ ] M8-BE-13 Cold start mitigation for Render free plan (keep-alive pings during pilot window) + documented upgrade path
- [ ] M8-BE-14 Backups: Supabase daily backup is not on the free plan, so run a nightly `pg_dump` job to private storage and test a restore

## Observability
- [ ] M8-BE-15 Structured logs + request IDs end to end (client → api → job)
- [ ] M8-BE-16 Metrics: job durations, failure rate, viva minutes, Gemini tokens/cost per assessment, email quota used
- [ ] M8-BE-17 Admin system-health endpoint (`/v1/admin/system`) for the web ops page
- [ ] M8-BE-18 Alerting (Sentry + email) for job failure spikes, viva failure > 5%, quota at 80%

## SSO & integrations readiness
- [ ] M8-BE-19 Institution SSO config model (OIDC/SAML metadata) + Supabase SAML provider setup guide
- [ ] M8-BE-20 Roster ERP sync interface (CSV over SFTP stub) documented for go-live

## Pilot
- [ ] M8-BE-21 Pilot seed: real-looking dummy batch (150 students, 30 submissions with known integrity cases)
- [ ] M8-BE-22 Runbook: start of pilot checklist, incident steps, how to grant retakes, how to re-run a failed job
- [ ] M8-BE-23 Calibration-set (20 samples) regression gate in CI (scoring agreement must not drop more than 3 points)

## Exit criteria (Phase 1 done)
- Every M0 to M7 acceptance criterion passes on staging with pilot seed data.
- p95 API < 300ms (excluding cold start). All integrity + scoring for 150 submissions finishes < 45 min.
- Zero high or critical security findings open. The leak test and object-level authorization test suite is green.
- The runbook has been tried in a dry-run pilot with faculty and student testers.
