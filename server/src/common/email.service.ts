import { Inject, Injectable } from '@nestjs/common';
import { DB, type Db } from './db';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** All app email goes to email_outbox in the MVP (shown at /outlook). Gmail API delivery comes later. */
@Injectable()
export class EmailService {
  constructor(@Inject(DB) private db: Db) {}

  send(to: string, kind: string, subject: string, paragraphs: string[], cta?: { label: string; url: string }) {
    const body = paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')
      + (cta ? `<p><a href="${esc(cta.url)}" style="display:inline-block;background:#23432f;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p>` : '')
      + '<p style="color:#69736c;font-size:13px">ProjX, Demo University</p>';
    return this.db.emailOutbox.create({ data: { to, subject, html: body, text: paragraphs.join('\n\n') + (cta ? `\n\n${cta.label}: ${cta.url}` : ''), kind } });
  }
}
