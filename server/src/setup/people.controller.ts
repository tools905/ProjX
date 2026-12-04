import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { inviteSchema } from '@projx/shared';
import { z } from 'zod';
import { forgetUser } from '../auth/auth.guard';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { AccountsService } from '../common/accounts.service';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';
import { env } from '../env';

const INVITE_DAYS = 7; // BR-48
const ROLE_NAME = { faculty: 'faculty', programme_admin: 'programme admin' } as const;

/** People and roles (F-PROG-08): staff list, invites, deactivate, remove. */
@Controller('v1/programme/people')
export class PeopleController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService,
    @Inject(AccountsService) private accounts: AccountsService, @Inject(EmailService) private email: EmailService) {}

  @Get()
  @Can('staff.manage')
  async list(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    const members = await this.db.membership.findMany({
      where: { scopeType: 'programme', scopeId: p.id, role: { in: ['faculty', 'programme_admin'] } },
      include: { user: { include: { courseStaff: { include: { course: { select: { code: true, name: true } } } } } } },
    });
    const byUser = new Map<string, { id: string; name: string; email: string; roles: string[]; courses: string[]; status: string; lastLoginAt: Date | null; you: boolean }>();
    for (const m of members) {
      const e = byUser.get(m.userId) ?? { id: m.userId, name: m.user.name, email: m.user.email, roles: [], status: m.user.status, lastLoginAt: m.user.lastLoginAt, you: m.userId === u.id,
        courses: m.user.courseStaff.map((c) => `${c.course.code} ${c.course.name}`) };
      e.roles.push(m.role);
      byUser.set(m.userId, e);
    }
    const invites = await this.db.staffInvite.findMany({ where: { programmeId: p.id, status: 'pending' }, orderBy: { createdAt: 'desc' } });
    return {
      people: [...byUser.values()].filter((x) => x.status !== 'invited').sort((a, b) => a.name.localeCompare(b.name)),
      invites: invites.map((i) => ({ id: i.id, name: i.name, email: i.email, role: i.role, note: i.note, createdAt: i.createdAt, expiresAt: i.expiresAt, expired: i.expiresAt < new Date() })),
    };
  }

  @Post('invites')
  @Can('staff.manage')
  async invite(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const i = parse(inviteSchema, body);
    const p = await this.scope.adminProgramme(u);
    await this.accounts.assertDomain(p.institutionId, i.email);
    const existing = await this.db.user.findUnique({ where: { email: i.email }, include: { memberships: true } });
    if (existing?.memberships.some((m) => m.scopeId === p.id && m.role === i.role)) {
      throw new ApiException('CONFLICT', `${i.name} is already ${ROLE_NAME[i.role]} in this programme.`, HttpStatus.CONFLICT);
    }
    if (i.role === 'programme_admin' && p.adminId) {
      throw new ApiException('CONFLICT', 'This programme already has an admin. One admin per programme for now.', HttpStatus.CONFLICT);
    }
    const { id } = await this.accounts.ensureUser({ institutionId: p.institutionId, email: i.email, name: i.name, status: existing ? existing.status : 'invited', role: i.role, createAuth: true });
    await this.accounts.member(id, i.role, p.id);
    await this.db.staffInvite.updateMany({ where: { programmeId: p.id, email: i.email, status: 'pending' }, data: { status: 'revoked' } });
    const inv = await this.db.staffInvite.create({ data: { programmeId: p.id, userId: id, email: i.email, name: i.name, role: i.role, note: i.note, invitedBy: u.id, expiresAt: this.expiry() } });
    forgetUser(id);
    await this.sendInvite(inv.email, inv.name, inv.role, p.name, u.name, inv.note);
    return inv;
  }

  @Post('invites/:id/resend')
  @Can('staff.manage')
  async resend(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { inv, p } = await this.ownInvite(u, id);
    const updated = await this.db.staffInvite.update({ where: { id }, data: { expiresAt: this.expiry() } });
    await this.sendInvite(inv.email, inv.name, inv.role, p.name, u.name, inv.note);
    return updated;
  }

  /** Revoking removes the pending account's access to this programme. */
  @Delete('invites/:id')
  @Can('staff.manage')
  async revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { inv, p } = await this.ownInvite(u, id);
    await this.db.staffInvite.update({ where: { id }, data: { status: 'revoked' } });
    const user = await this.db.user.findUnique({ where: { id: inv.userId } });
    if (user?.status === 'invited') await this.db.membership.deleteMany({ where: { userId: inv.userId, role: inv.role, scopeId: p.id } });
    return { ok: true };
  }

  @Patch(':userId')
  @Can('staff.manage')
  async setActive(@CurrentUser() u: AuthUser, @Param('userId', ParseUUIDPipe) userId: string, @Body() body: unknown) {
    const { active } = parse(z.object({ active: z.boolean() }), body);
    await this.ownMember(u, userId);
    if (userId === u.id) throw new ApiException('CONFLICT', 'You cannot deactivate yourself.', HttpStatus.CONFLICT);
    await this.db.user.update({ where: { id: userId }, data: { status: active ? 'active' : 'deactivated' } });
    forgetUser(userId);
    return { ok: true };
  }

  /** Removes the person's staff roles in this programme and their course assignments. Their account stays. */
  @Delete(':userId')
  @Can('staff.manage')
  async remove(@CurrentUser() u: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    const p = await this.ownMember(u, userId);
    if (userId === u.id) throw new ApiException('CONFLICT', 'You cannot remove yourself.', HttpStatus.CONFLICT);
    await this.db.$transaction([
      this.db.courseStaff.deleteMany({ where: { userId, course: { term: { programmeId: p.id } } } }),
      this.db.membership.deleteMany({ where: { userId, scopeId: p.id, role: { in: ['faculty', 'programme_admin'] } } }),
    ]);
    forgetUser(userId);
    return { ok: true };
  }

  private expiry() { return new Date(Date.now() + INVITE_DAYS * 864e5); }

  private sendInvite(email: string, name: string, role: 'faculty' | 'programme_admin' | 'student', programme: string, by: string, note?: string | null) {
    return this.email.send(email, 'invite.staff', `You're invited to ProjX as ${ROLE_NAME[role as 'faculty']}`, [
      `Hello ${name},`,
      `${by} has invited you to ProjX as ${ROLE_NAME[role as 'faculty']} for ${programme}.`,
      ...(note ? [`Note from ${by}: ${note}`] : []),
      `Sign in with this email address. We will send you a one-time code. This invite expires in ${INVITE_DAYS} days.`,
    ], { label: 'Sign in to ProjX', url: `${env.WEB_ORIGIN}/login` });
  }

  private async ownInvite(u: AuthUser, id: string) {
    const p = await this.scope.adminProgramme(u);
    const inv = await this.db.staffInvite.findFirst({ where: { id, programmeId: p.id, status: 'pending' } });
    if (!inv) throw new ApiException('NOT_FOUND', 'Invite not found.', HttpStatus.NOT_FOUND);
    return { inv, p };
  }

  private async ownMember(u: AuthUser, userId: string) {
    const p = await this.scope.adminProgramme(u);
    const m = await this.db.membership.findFirst({ where: { userId, scopeId: p.id, role: { in: ['faculty', 'programme_admin'] } } });
    if (!m) throw new ApiException('NOT_FOUND', 'Person not found in this programme.', HttpStatus.NOT_FOUND);
    return p;
  }
}
