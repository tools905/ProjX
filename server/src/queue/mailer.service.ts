import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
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
export class MailerService implements OnModuleInit {
  private log = new Logger('Mailer');
  private transport: Transporter | null = env.SMTP_HOST
    ? nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }, pool: true, maxConnections: 2 })
    : null;
  constructor(@Inject(DB) private db: Db, @Inject(QueueService) private q: QueueService) {}

  get enabled() { return !!this.transport; }

  async onModuleInit() {
    await this.q.register<{ outboxId: string }>('email.send', (d) => this.deliver(d.outboxId));
    if (this.transport) this.log.log(`SMTP delivery on via ${env.SMTP_HOST} as ${env.EMAIL_FROM}`);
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
