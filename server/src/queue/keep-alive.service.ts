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
    // Also keep the web app awake when it is hosted on Render too (WEB_ORIGIN, unless it's localhost).
    const web = env.WEB_ORIGIN.split(',').map((x) => x.trim().replace(/\/$/, '')).filter((x) => x.startsWith('https://'));
    const targets = [`${base}/v1/health`, ...web.map((w) => `${w}/login`)];
    const ping = () => Promise.all(targets.map((url) => fetch(url, { signal: AbortSignal.timeout(30_000) })
      .then((r) => { if (!r.ok) this.log.warn(`ping ${url} ${r.status}`); })
      .catch((e) => this.log.warn(`ping ${url} failed: ${(e as Error).message}`))));
    this.timer = setInterval(ping, env.KEEPALIVE_MINUTES * 60_000);
    this.log.log(`pinging ${targets.join(', ')} every ${env.KEEPALIVE_MINUTES} min so Render does not put them to sleep`);
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
}
