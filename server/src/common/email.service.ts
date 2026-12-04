import { Inject, Injectable } from '@nestjs/common';
import { env } from '../env';
import { MailerService } from '../queue/mailer.service';
import { DB, type Db } from './db';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Every app email is written to email_outbox (log + dev mailbox) and, when SMTP is configured, delivered by the email.send job. */
@Injectable()
export class EmailService {
  constructor(@Inject(DB) private db: Db, @Inject(MailerService) private mailer: MailerService) {}

  async send(to: string, kind: string, subject: string, paragraphs: string[], cta?: { label: string; url: string }) {
    const body = paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')
      + (cta ? `<p><a href="${esc(cta.url)}" style="display:inline-block;background:#23432f;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p>` : '')
      + `<p style="color:#69736c;font-size:13px">ProjX${env.EMAIL_FOOTER ? `, ${esc(env.EMAIL_FOOTER)}` : ''}</p>`;
    const row = await this.db.emailOutbox.create({ data: { to, subject, html: body, text: paragraphs.join('\n\n') + (cta ? `\n\n${cta.label}: ${cta.url}` : ''), kind } });
    await this.mailer.queue(row.id, to);
    const user = await this.db.user.findFirst({ where: { email: { equals: to, mode: 'insensitive' } }, select: { id: true } });
    if (user) await this.notify([user.id], kind, subject, paragraphs.slice(1).join(' '), cta?.url);
    return row;
  }

  /** In-app only (no email), e.g. "AI marking finished" for faculty. `url` may be absolute; it is stored as a path. */
  async notify(userIds: string[], kind: string, title: string, body = '', url?: string) {
    const path = url ? url.replace(/^https?:\/\/[^/]+/, '') || '/' : null;
    await this.db.notification.createMany({ data: [...new Set(userIds)].map((userId) => ({ userId, kind, title, body: body.slice(0, 500), url: path })) }).catch(() => undefined);
  }
}
