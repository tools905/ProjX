import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { DB, type Db } from '../common/db';
import { env } from '../env';
import { QueueService } from './queue.service';

/**
 * Delivers app emails over SMTP (Google Workspace in the pilot). Every email is first written to email_outbox
 * (the log, and the dev mailbox at /outlook); an `email.send` job then delivers it, with retries, and stamps sent_at.
 * Without SMTP_HOST nothing is delivered: local dev and tests keep using the dev mailbox only.
 */
@Injectable()
export class MailerService implements OnModuleInit, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | null = null;
  private log = new Logger('Mailer');
  private transport: Transporter | null = env.SMTP_HOST
    ? nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }, pool: true, maxConnections: 2 })
    : null;
  constructor(@Inject(DB) private db: Db, @Inject(QueueService) private q: QueueService) {}

  get enabled() { return !!this.transport; }

  async onModuleInit() {
    await this.q.register<{ outboxId: string }>('email.send', (d) => this.deliver(d.outboxId));
    if (this.transport) {
      this.log.log(`SMTP delivery on via ${env.SMTP_HOST} as ${env.EMAIL_FROM}`);
      this.timer = setInterval(() => void this.pickUpSignInCodes().catch((e) => this.log.warn(`sign-in code pickup: ${(e as Error).message}`)), 2000);
    }
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /**
   * Sign-in codes are written to email_outbox by Supabase's Send Email hook (public.send_email_hook), so every code
   * shows in /outlook. Every 2 s we claim new codes for real addresses (not EMAIL_SKIP_DOMAINS) and queue them for
   * delivery. The claim is atomic (FOR UPDATE SKIP LOCKED + a "queued" flag), so a code is sent once even with
   * several API instances. Codes older than 10 minutes have expired and are left alone.
   */
  private async pickUpSignInCodes() {
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      UPDATE email_outbox SET meta = meta || '{"queued": true}'::jsonb
      WHERE id IN (
        SELECT id FROM email_outbox
        WHERE kind LIKE 'auth.%' AND sent_at IS NULL AND (meta->>'queued') IS NULL
          AND created_at > now() - interval '10 minutes'
          AND NOT (split_part(lower(to_email), '@', 2) = ANY(${this.skip}::text[]))
        ORDER BY created_at LIMIT 20 FOR UPDATE SKIP LOCKED)
      RETURNING id`;
    for (const r of rows) await this.q.send('email.send', { outboxId: r.id, ownerId: 'system' });
  }

  private skip = env.EMAIL_SKIP_DOMAINS.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
  /** Demo and test addresses are never sent for real (they would bounce and use up the daily sending limit). */
  deliverable(to: string) { return !this.skip.includes(to.split('@')[1]?.toLowerCase() ?? ''); }

  /** Queue delivery of an outbox row. No-op without SMTP, or for demo/test addresses. */
  async queue(outboxId: string, to?: string) {
    if (this.transport && (!to || this.deliverable(to))) await this.q.send('email.send', { outboxId, ownerId: 'system' });
  }

  /** Idempotent: an email already marked sent is not sent again on a retry. */
  private async deliver(outboxId: string) {
    const m = await this.db.emailOutbox.findUnique({ where: { id: outboxId } });
    if (!m || m.sentAt || !this.transport || !this.deliverable(m.to)) return { skipped: true };
    await this.transport.sendMail({ from: env.EMAIL_FROM, to: m.to, subject: m.subject, html: m.html, text: m.text ?? undefined });
    await this.db.emailOutbox.update({ where: { id: outboxId }, data: { sentAt: new Date() } });
    return { sent: true };
  }
}
