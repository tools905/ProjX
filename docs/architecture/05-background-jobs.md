# 05 Background Jobs (pg-boss)

pg-boss runs in the `pgboss` schema of Supabase Postgres. The API **only enqueues** through its producer. `server/src/worker` consumes.

**Free tier (MVP):** Render's free plan has no background workers, so the worker consumers run inside the API process with `WORKER_IN_PROCESS=true` (same code, same queues; the API web service sleeps after 15 min, so jobs wait for wake-up). On paid plans the flag is false and `server/src/worker` runs as a separate Render background worker. See [09](09-infrastructure-deployment.md). See [ADR-001](11-adr/ADR-001-pg-boss-over-bullmq.md).

## Connection
- Worker uses the **direct** (session) connection (port 5432), because LISTEN/NOTIFY and advisory locks need it. The API can enqueue through the pooler (`boss.send` is a plain INSERT).
- Pool size: worker 5, API 3. That stays within the Supabase free connection limits.

## Queues
| Queue | Trigger | Concurrency | Retry | Timeout | Notes |
|---|---|---|---|---|---|
| `roster.import` | CSV uploaded | 1 | 2 | 5m | validates rows, writes report, notifies admin on errors |
| `submission.extract` | submit (after ClamAV scan passes) | 4 | 3 exp | 5m | PDF/DOCX/PPTX/XLSX → text, zip/repo → file tree; stores extracted text |
| `integrity.batch` | after extract | 2 | 3 | 10m | shingling + MinHash vs batch; winnowing for code |
| `integrity.web` | after extract | 2 | 3 | 10m | ~10 sampled sentences → Gemini + Google Search grounding, fuzzy-confirmed; results "indicative" (rate-limited, capped) |
| `integrity.citation` | after extract | 4 | 5 exp | 5m | Crossref/OpenAlex lookups, 1 req/s polite pool |
| `integrity.contribution` | after extract (team) | 2 | 3 | 5m | GitHub commits/blame per member |
| `integrity.finalize` | all above done | 4 | 3 | 1m | compute light, set viva_ready, notify |
| `viva.plan` | viva_ready | 4 | 3 | 2m | build question plan (70/30) with Gemini Flash |
| `viva.postprocess` | session ended | 2 | 3 | 5m | finalize transcript, store audio |
| `viva.score` | after postprocess | 2 | 3 exp | 5m | Flash + Pro in parallel, cross-check |
| `viva.clips` | after score | 2 | 3 | 5m | cut ≤15s clips (ffmpeg) for evidence spans |
| `scorecard.build` | after clips | 4 | 3 | 1m | merge integrity + scores + splits, risk rank, memo draft |
| `grading.queue_ready` | all scorecards built for assessment | 1 | 3 | 1m | notify faculty |
| `grades.publish` | faculty publish | 1 | 3 | 5m | flip status, notify students |
| `lms.export` | publish | 1 | 3 | 5m | CSV export (API connectors at go-live) |
| `reports.generate` | requested | 1 | 2 | 10m | CO/PO attainment, NAAC/NBA PDF, audit export |
| `notify.send` | any event | 8 | 5 exp | 30s | in-app row + Gmail send per prefs |
| `notify.digest` | cron 08:00 IST | 1 | 3 | 5m | daily red-case digest |
| `cron.nudges` | cron hourly | 1 | 1 | 5m | deadline 48h, viva 24h (only where `nudge_settings.auto_enabled`), grading overdue; processing-failed nudges fire from the DLQ handler straight away |
| `viva.translate` | after postprocess, when language ≠ English | 2 | 3 | 5m | English translation per turn (`viva_turns.text_en`); scoring waits for it |
| `viva.identity` | identity check request | 4 | 2 | 30s | face match against the ID photo; image discarded after the result |
| `roster.undo` | admin undoes an import | 1 | 2 | 5m | removes entities created by the import, except users who already signed in |
| `privacy.export` | data request (export) | 1 | 3 | 15m | builds a zip of the student's data (submissions, transcripts, grades, feedback), signed URL, notifies |
| `privacy.delete` | data request (deletion) completed | 1 | 3 | 15m | deletes personal data except legally required grade records; audit row per table |
| `cron.privacy_due` | cron hourly | 1 | 1 | 1m | notify admin of data requests due within 24 h |
| `cron.cleanup` | cron daily 02:00 | 1 | 1 | 15m | expire idempotency keys and invites; purge viva recordings + clips `recording_retention_days` after the appeal window, integrity reports `integrity_report_retention_days` after publish (BR-37); audit each deletion |

## Orchestration
Fan-out/fan-in uses a `job_state` row per submission (`integrity_pending text[]`). Each integrity job removes itself inside a transaction, and the one that empties the array enqueues `integrity.finalize`. pg-boss `singletonKey = submissionId:<stage>` prevents duplicate fan-outs.

```mermaid
flowchart LR
  submit --> extract --> B[integrity.batch] & W[integrity.web] & C[integrity.citation] & G[integrity.contribution]
  B & W & C & G --> finalize --> plan[viva.plan] --> ready((viva unlocked))
  session((viva ended)) --> post[viva.postprocess] --> score[viva.score] --> clips[viva.clips] --> sc[scorecard.build]
```

## Idempotency rules
- Each handler is safe to re-run. It writes with `ON CONFLICT (natural key) DO UPDATE` and checks state before transitioning (`UPDATE ... WHERE status = expected`).
- External side effects (email, LMS) record a `dedupe_key` in `outbound_events` before sending.
- AI calls store `ai_score_runs` keyed by (submission, student, model, prompt_version). A retry reuses the stored result if one is present.

## Failure handling
- After the retry limit, a job goes to a dead-letter queue (`<queue>__dlq`). The submission moves to `processing_failed`, and student and faculty get the "Processing or viva failed" notification.
- An admin "Jobs" page (institution admin only) lists DLQ items with a retry button.
- Gemini 429s back off exponentially with jitter. A global token-bucket keyed by model in Postgres (`rate_buckets`) keeps us under free-tier RPM.

## Peak load (weekend batch ~150 submissions)
Extract + integrity takes ~30s per submission at concurrency 2–4, which clears a batch in under 30 min. Viva scoring takes 2 models × ~10s, so 150 vivas finish in ~15 min. Both are well within the target turnaround.
