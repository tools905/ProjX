import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import PgBoss from 'pg-boss';
import { env } from '../env';

/** Connection errors worth retrying: pool full (EMAXCONNSESSION / too many clients), network blips, DB restarting. */
export function transient(e: unknown) {
  const m = `${(e as { code?: string })?.code ?? ''} ${(e as Error)?.message ?? ''}`;
  return /EMAXCONNSESSION|max clients|too many clients|53300|57P03|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|Connection terminated/i.test(m);
}

export type JobHandler<T> = (data: T, job: { id: string; name: string }) => Promise<unknown>;

/**
 * pg-boss on Supabase Postgres (ADR-001). In the MVP the consumers run inside
 * the API process (WORKER_IN_PROCESS=true, Render free has no workers).
 * Every job carries ownerId so GET /v1/jobs/:queue/:id can check access.
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private log = new Logger('Queue');
  private boss = new PgBoss({ connectionString: env.DIRECT_URL, schema: 'pgboss', max: Number(process.env.QUEUE_POOL) || 2 });
  private ready: Promise<void> | null = null;
  private handlers = new Map<string, JobHandler<any>>();

  /**
   * Starts pg-boss, retrying while the database refuses connections (e.g. the session pooler is full during a
   * rolling deploy: EMAXCONNSESSION). A full pool must never crash the API on boot (11 Dec 2026 outage).
   */
  start() {
    this.ready ??= (async () => {
      this.boss.on('error', (e) => this.log.error(e));
      for (let attempt = 1; ; attempt++) {
        try { await this.boss.start(); break; }
        catch (e) {
          if (!transient(e) || attempt >= 12) { this.ready = null; throw e; }
          const wait = Math.min(30_000, 2_000 * attempt);
          this.log.warn(`pg-boss start failed (${(e as Error).message}); retrying in ${wait / 1000}s (attempt ${attempt})`);
          await new Promise((r) => setTimeout(r, wait));
        }
      }
      this.log.log('pg-boss started');
    })();
    return this.ready;
  }

  /** Register a consumer. Defaults: 3 retries with backoff, 15 min expiry (docs/build/backend/M0). */
  /** `workers`: how many jobs of this queue run at the same time in this process (default 1). */
  async register<T extends object>(name: string, handler: JobHandler<T>, opts: { workers?: number } = {}) {
    this.handlers.set(name, handler);
    try { await this.start(); }
    catch (e) {
      if (!transient(e)) throw e;
      // Still no database after the retries: keep the API serving and try this queue again in the background.
      this.log.error(`queue ${name} not started yet (${(e as Error).message}); retrying in 60s`);
      setTimeout(() => { this.register(name, handler, opts).catch((x) => this.log.error(`queue ${name}: ${(x as Error).message}`)); }, 60_000).unref();
      return;
    }
    await this.createQueue(name);
    if (!env.WORKER_IN_PROCESS) return;
    for (let w = 0; w < Math.max(1, opts.workers ?? 1); w++) {
      await this.boss.work<T>(name, { batchSize: 1, pollingIntervalSeconds: 1 }, async ([job]) => {
        this.log.log(`${name} ${job.id} started`);
        try {
          return await handler(job.data, { id: job.id, name });
        } catch (e) {
          this.log.error(`${name} ${job.id} failed: ${(e as Error).message}`);
          throw e;
        }
      });
    }
  }

  /**
   * Modules register their queues at the same time on boot. Concurrent pg-boss create_queue calls deadlock on a
   * fresh database (Postgres 40P01) and crash the API, so queues are created one at a time, with a retry on deadlock.
   */
  private creating: Promise<unknown> = Promise.resolve();
  private createQueue(name: string) {
    const run = async () => {
      for (let attempt = 1; ; attempt++) {
        try { return await this.boss.createQueue(name, { name, retryLimit: 3, retryBackoff: true, expireInSeconds: 900 } as PgBoss.Queue); }
        catch (e) {
          if ((e as { code?: string }).code !== '40P01' || attempt >= 5) throw e;
          await new Promise((r) => setTimeout(r, 200 * attempt));
        }
      }
    };
    const next = this.creating.then(run, run);
    this.creating = next.catch(() => undefined);
    return next;
  }

  /** Cron schedule (pg-boss keeps one schedule per queue name, so calling this on every boot is safe). */
  async schedule(name: string, cron: string) {
    try {
      await this.start();
      await this.boss.schedule(name, cron, { ownerId: 'system' }, { tz: 'Asia/Kolkata' });
    } catch (e) {
      if (!transient(e)) throw e;
      this.log.error(`schedule ${name} not set yet (${(e as Error).message}); retrying in 60s`);
      setTimeout(() => { this.schedule(name, cron).catch((x) => this.log.error(`schedule ${name}: ${(x as Error).message}`)); }, 60_000).unref();
    }
  }

  async send<T extends object>(name: string, data: T & { ownerId: string }, opts?: { startAfterSec?: number }) {
    await this.start();
    const id = await this.boss.send(name, data, opts?.startAfterSec ? { startAfter: Math.ceil(opts.startAfterSec) } : {});
    if (!id) throw new Error(`Could not queue ${name}`);
    return id;
  }

  async get(name: string, id: string) {
    await this.start();
    return this.boss.getJobById<{ ownerId?: string }>(name, id);
  }

  async onModuleDestroy() { await this.boss.stop({ graceful: false, wait: false, close: true }).catch(() => undefined); }
}
