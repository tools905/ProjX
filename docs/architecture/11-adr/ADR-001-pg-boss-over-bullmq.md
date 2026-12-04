# ADR-001: pg-boss over BullMQ

**Context.** Integrity checks, viva scoring, reports and notifications need a durable queue with retries, scheduling (cron nudges, digests) and concurrency control. BullMQ needs Redis, which is another service, another free tier with limits and another failure point. The MVP load is about 150 submissions per batch.

**Decision.** Use **pg-boss** in the `pgboss` schema of the existing Supabase Postgres. The API enqueues and `server/src/worker` consumes. All access goes through a `QueueService` interface in `server/src/queue` and `server/src/worker`.

**Consequences.**
- No extra infra. Jobs can be enqueued in the same transaction as the state change, which avoids the outbox problem.
- Cron, retries with backoff, singleton keys, dead-letter queues and expiry are built in.
- Throughput is lower than Redis and adds DB load and connections. That's fine up to tens of thousands of jobs per hour. The worker needs a direct (non-pooled) connection.
- Migration path: swap the `QueueService` implementation to BullMQ when queue load threatens DB performance (see doc 10).
