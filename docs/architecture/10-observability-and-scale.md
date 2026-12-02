# 10 Observability and Scale

## Logging
- Structured JSON logs (pino via `nestjs-pino`) carry `requestId`, `userId`, `role`, `institutionId` and `jobId`. PII (emails, transcripts) is redacted.
- The `X-Request-Id` header propagates from client to API to job payload, so one request is traceable end to end.
- Sinks: Render log stream to Better Stack (free tier) in the MVP.

## Errors and tracing
- **Sentry** in web (`@sentry/nextjs`), mobile (`@sentry/react-native`), API and worker. Releases are tagged by git SHA / EAS build. Source maps are uploaded in CI.
- Sentry performance tracing at a 10% sample rate in the MVP. OpenTelemetry can be added at go-live.

## Metrics and dashboards
| Metric | Source | Alert |
|---|---|---|
| API p95 latency, 5xx rate | Sentry / logs | 5xx > 2% for 5 min |
| Queue depth and age per queue | `pgboss.job` query, admin Jobs page | oldest job > 15 min |
| DLQ count | pg-boss | > 0 for viva.* / grades.* |
| Viva completion rate, reconnects, failures | `viva_sessions` | failure > 5% |
| AI cost per submission, tokens, latency | `ai_score_runs` | daily cost > budget |
| Cross-check disagreement rate | `scorecard_items.delta_flag` | > 25% (prompt/rubric issue) |
| Grading turnaround (viva done → published) | scorecards | overdue vs policy |

A product analytics dashboard (admin progress grid) is built from the same tables.

## Path from 150 to 500,000+ submissions
| Stage | Volume | Changes |
|---|---|---|
| MVP | ~150/batch | free tiers, single worker, pg-boss |
| Pilot / go-live | ~5k/term | paid Render (2× API, 2× worker, agent pool), Supabase Pro + PITR, paid Gemini, LiveKit Ship, Workspace email or a transactional provider |
| Multi-university | ~50k/term | separate worker pools per queue class (CPU: extract/integrity; IO: AI, email), read replica for reports, partition `audit_log`, `viva_turns` and `notifications` by month, CDN for clips |
| 500k+ | peak 20k vivas/day | move the queue to a dedicated Postgres or BullMQ/Redis behind the same `QueueService` interface (ADR-001), a vector or ANN index for batch similarity (LSH buckets table → pgvector / dedicated service), LiveKit agent autoscaling (k8s or LiveKit Cloud managed agents), Gemini provisioned throughput, per-institution data isolation (schema or project per tenant if contracts require it) |

## Design choices that keep scale open
- The queue sits behind a `QueueService` interface, so the producer and consumer code doesn't depend on pg-boss.
- All heavy work is idempotent and keyed, which means horizontal workers are safe.
- Tenancy key `institution_id` on every table.
- Stateless API (JWT), and files in object storage.
