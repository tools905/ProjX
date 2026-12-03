import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { parse } from '../common/zod';

/** The bell: the signed-in user's own notifications only. */
@Controller('v1/notifications')
export class NotificationsController {
  constructor(@Inject(DB) private db: Db) {}

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    const [items, unread] = await Promise.all([
      this.db.notification.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.db.notification.count({ where: { userId: u.id, readAt: null } }),
    ]);
    return { unread, items: items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, url: n.url, read: !!n.readAt, at: n.createdAt.toISOString() })) };
  }

  /** Mark some (ids) or all as read. */
  @Post('read')
  async read(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(100).optional() }), body ?? {});
    await this.db.notification.updateMany({ where: { userId: u.id, readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
    return { ok: true };
  }
}
