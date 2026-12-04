import { Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import type { EmailOutbox } from '@prisma/client';
import type { OutboxMail } from '@projx/shared';
import { Public } from '../auth/decorators';
import { DB, type Db } from '../common/db';
import { env } from '../env';

/** Dev/staging mailbox (decision 2 Dec 2026). Open without login; disabled unless DEV_OUTBOX_ENABLED=true. */
@Public()
@Controller('v1/dev/outbox')
export class OutboxController {
  constructor(@Inject(DB) private db: Db) {}

  private guard() { if (!env.DEV_OUTBOX_ENABLED) throw new NotFoundException(); }

  private map = (r: EmailOutbox): OutboxMail =>
    ({ id: r.id, to: r.to, subject: r.subject, html: r.html, text: r.text, kind: r.kind, createdAt: r.createdAt.toISOString() });

  @Get()
  async list(@Query('to') to?: string, @Query('limit') limit = '50') {
    this.guard();
    const rows = await this.db.emailOutbox.findMany({
      where: to ? { to: { contains: to, mode: 'insensitive' } } : undefined,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(limit) || 50, 200),
    });
    return { items: rows.map(this.map) };
  }

  @Get(':id')
  async one(@Param('id', ParseUUIDPipe) id: string) {
    this.guard();
    const r = await this.db.emailOutbox.findUnique({ where: { id } });
    if (!r) throw new NotFoundException();
    return this.map(r);
  }
}
