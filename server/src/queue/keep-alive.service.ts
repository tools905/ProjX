import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { env } from '../env';

/**
 * Render's free plan puts a service to sleep after 15 minutes without incoming traffic, which also pauses the
 * background jobs (AI marking, emails). The API pings its own public URL every few minutes so it never goes idle.
 * Render sets RENDER_EXTERNAL_URL automatically; KEEPALIVE_URL overrides it. Nothing runs locally (no URL set).
 */
@Injectable()
export class KeepAliveService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('KeepAlive');
  private timer: ReturnType<typeof setInterval> | null = null;

  onModuleInit() {
    const base = (env.KEEPALIVE_URL || env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
    if (!base || env.KEEPALIVE_MINUTES <= 0) return;
    const ping = () => fetch(`${base}/v1/health`, { signal: AbortSignal.timeout(20_000) })
      .then((r) => { if (!r.ok) this.log.warn(`ping ${r.status}`); })
      .catch((e) => this.log.warn(`ping failed: ${(e as Error).message}`));
    this.timer = setInterval(ping, env.KEEPALIVE_MINUTES * 60_000);
    this.log.log(`pinging ${base}/v1/health every ${env.KEEPALIVE_MINUTES} min so Render does not put the API to sleep`);
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
}
