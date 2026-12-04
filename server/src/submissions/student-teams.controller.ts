import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { teamNameSchema } from '@projx/shared';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException, forbidden } from '../common/errors';
import { parse } from '../common/zod';
import { env } from '../env';
import { first, iso, WorkService, type FullTeam, type StudentAssessment } from './work.service';

/** F-TEAM-01: students form teams. Faculty only lock teams and place students left without one (decision 2 Dec 2026). */
@Controller('v1/student')
export class StudentTeamsController {
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(EmailService) private email: EmailService) {}

  @Get('assessments/:id/team')
  @Can('team.join')
  async get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { a } = await this.work.forStudent(u, id);
    return this.view(a, u);
  }

  private async view(a: StudentAssessment, u: AuthUser) {
    if (a.mode !== 'team') return { mode: 'individual' as const };
    const [team, pending] = await Promise.all([
      this.work.teamOf(a.id, u.id),
      this.db.teamInvite.findMany({
        where: { inviteeId: u.id, status: 'pending', team: { assessmentId: a.id } },
        include: { team: { include: { members: { include: { user: true } } } } }, orderBy: { createdAt: 'desc' },
      }),
    ]);
    const invites = team ? [] : pending;
    const inviters = new Map((await this.db.user.findMany({ where: { id: { in: invites.map((i) => i.invitedBy) } } })).map((x) => [x.id, x.name]));
    return {
      mode: 'team' as const, min: a.teamMin!, max: a.teamMax!, locked: a.teamsLocked, lockAt: iso(a.teamLockAt), crossSection: a.crossSectionTeams,
      team: team && this.teamView(team, u, a),
      invites: invites.map((i) => ({ id: i.id, team: i.team.name, from: inviters.get(i.invitedBy) ?? 'A classmate', members: i.team.members.map((m) => m.user.name), full: i.team.members.length >= a.teamMax! })),
    };
  }

  private teamView(t: FullTeam, u: AuthUser, a: StudentAssessment) {
    const seats = t.members.length + t.invites.length;
    return {
      id: t.id, name: t.name,
      members: t.members.map((m) => ({ id: m.userId, name: m.user.name, roll: m.user.rollNo, you: m.userId === u.id })),
      invites: t.invites.map((i) => ({ id: i.id, name: i.invitee.name, roll: i.invitee.rollNo })),
      short: 0, canInvite: !a.teamsLocked && seats < a.teamMax!, // team size is the most members; smaller teams can still submit
    };
  }

  /** Classmates who can be invited: same section unless faculty allowed mixing, not on a team, not invited by this team. */
  @Get('assessments/:id/classmates')
  @Can('team.join')
  async classmates(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { a, sectionId } = await this.work.forStudent(u, id);
    const team = await this.work.teamOf(id, u.id);
    const taken = new Set((await this.db.teamMember.findMany({ where: { assessmentId: id }, select: { userId: true } })).map((m) => m.userId));
    const invited = new Set(team?.invites.map((i) => i.inviteeId) ?? []);
    const roster = (await this.work.roster(a)).filter((r) => (a.crossSectionTeams || r.sectionId === sectionId) && !taken.has(r.user.id) && r.user.id !== u.id);
    return { items: roster.map((r) => ({ id: r.user.id, name: r.user.name, roll: r.user.rollNo, section: r.section, invited: invited.has(r.user.id) })) };
  }

  @Post('assessments/:id/team')
  @Can('team.join')
  async create(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { name } = parse(teamNameSchema, body);
    // Classmates picked when forming the team join it straight away (4 Dec 2026: pick and go, no invites to accept).
    const { inviteIds } = parse(z.object({ inviteIds: z.array(z.string().uuid()).max(20).default([]) }).passthrough(), body);
    const { a } = await this.work.forStudent(u, id);
    if (a.mode !== 'team') throw new ApiException('CONFLICT', 'This is individual work.', HttpStatus.CONFLICT);
    this.work.assertUnlocked(a);
    if (await this.work.teamOf(id, u.id)) throw new ApiException('CONFLICT', 'You are already on a team for this assessment.', HttpStatus.CONFLICT);
    const picks = [...new Set(inviteIds)];
    if (picks.length + 1 > a.teamMax!) throw new ApiException('VALIDATION', `A team has at most ${a.teamMax} members including you. Pick up to ${a.teamMax! - 1}.`, HttpStatus.BAD_REQUEST);
    const open = new Map((await this.classmates(u, id)).items.map((c) => [c.id, c]));
    const gone = picks.filter((p) => !open.has(p));
    if (gone.length) throw new ApiException('CONFLICT', 'Someone you picked just joined another team. Pick again.', HttpStatus.CONFLICT);
    try {
      await this.db.$transaction(async (tx) => {
        const t = await tx.team.create({ data: { assessmentId: id, name, createdBy: u.id, members: { create: { assessmentId: id, userId: u.id } } } });
        if (picks.length) await tx.teamMember.createMany({ data: picks.map((p) => ({ teamId: t.id, assessmentId: id, userId: p })) });
        if (picks.length) await tx.teamInvite.updateMany({ where: { inviteeId: { in: picks }, status: 'pending', team: { assessmentId: id } }, data: { status: 'cancelled' } });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ApiException('CONFLICT', 'That name is taken. Try another.', HttpStatus.CONFLICT);
      throw e;
    }
    const invitees = await this.db.user.findMany({ where: { id: { in: picks } } });
    await Promise.all(invitees.map((v) => this.email.send(v.email, 'team.joined', `${u.name} added you to “${name}”`, [
      `Hello ${first(v.name)},`, `${u.name} formed the team “${name}” for ${a.title} and added you. Your team submits together.`,
    ], { label: 'Open the assessment', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}` }).catch(() => undefined)));
    return this.view(a, u);
  }

  @Post('teams/:teamId/invites')
  @Can('team.join')
  async invite(@CurrentUser() u: AuthUser, @Param('teamId', ParseUUIDPipe) teamId: string, @Body() body: unknown) {
    const { userId } = parse(z.object({ userId: z.string().uuid() }), body);
    const { a, team } = await this.myTeam(u, teamId);
    this.work.assertUnlocked(a);
    if (team.members.length + team.invites.length >= a.teamMax!) throw new ApiException('CONFLICT', `Your team is full (${a.teamMax} including pending invites).`, HttpStatus.CONFLICT);
    const ok = (await this.classmates(u, a.id)).items.find((c) => c.id === userId);
    if (!ok) throw new ApiException('VALIDATION', a.crossSectionTeams ? 'This classmate is already on a team.' : 'You can only invite classmates from your section who are not on a team.', HttpStatus.BAD_REQUEST);
    // Added straight to the team (pick and go).
    await this.db.$transaction([
      this.db.teamMember.create({ data: { teamId, assessmentId: a.id, userId } }),
      this.db.teamInvite.updateMany({ where: { inviteeId: userId, status: 'pending', team: { assessmentId: a.id } }, data: { status: 'cancelled' } }),
    ]);
    const invitee = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    await this.email.send(invitee.email, 'team.joined', `${u.name} added you to “${team.name}”`, [
      `Hello ${first(invitee.name)},`, `${u.name} added you to the team “${team.name}” for ${a.title}. Your team submits together.`,
    ], { label: 'Open the assessment', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}` }).catch(() => undefined);
    return this.view(a, u);
  }

  @Delete('teams/:teamId/invites/:inviteId')
  @Can('team.join')
  async cancel(@CurrentUser() u: AuthUser, @Param('teamId', ParseUUIDPipe) teamId: string, @Param('inviteId', ParseUUIDPipe) inviteId: string) {
    const { a } = await this.myTeam(u, teamId);
    await this.db.teamInvite.updateMany({ where: { id: inviteId, teamId, status: 'pending' }, data: { status: 'cancelled' } });
    return this.view(a, u);
  }

  @Post('invites/:inviteId/accept')
  @Can('team.join')
  async accept(@CurrentUser() u: AuthUser, @Param('inviteId', ParseUUIDPipe) inviteId: string) {
    const inv = await this.invite_(u, inviteId);
    const { a } = await this.work.forStudent(u, inv.team.assessmentId);
    this.work.assertUnlocked(a);
    if (await this.work.teamOf(a.id, u.id)) throw new ApiException('CONFLICT', 'Leave your current team before joining another.', HttpStatus.CONFLICT);
    const team = (await this.work.team(inv.teamId))!;
    if (team.members.length >= a.teamMax!) throw new ApiException('CONFLICT', `“${team.name}” is already full.`, HttpStatus.CONFLICT);
    await this.db.$transaction([
      this.db.teamMember.create({ data: { teamId: team.id, assessmentId: a.id, userId: u.id } }),
      this.db.teamInvite.update({ where: { id: inviteId }, data: { status: 'accepted' } }),
      this.db.teamInvite.updateMany({ where: { inviteeId: u.id, status: 'pending', id: { not: inviteId }, team: { assessmentId: a.id } }, data: { status: 'cancelled' } }),
    ]);
    for (const m of team.members) await this.email.send(m.user.email, 'team.joined', `${u.name} joined “${team.name}”`, [`Hello ${first(m.user.name)},`, `${u.name} accepted the invite and is now on your team for ${a.title}.`]);
    return this.view(a, u);
  }

  @Post('invites/:inviteId/decline')
  @Can('team.join')
  async decline(@CurrentUser() u: AuthUser, @Param('inviteId', ParseUUIDPipe) inviteId: string) {
    const inv = await this.invite_(u, inviteId);
    const { a } = await this.work.forStudent(u, inv.team.assessmentId);
    await this.db.teamInvite.update({ where: { id: inviteId }, data: { status: 'declined' } });
    const by = await this.db.user.findUnique({ where: { id: inv.invitedBy } });
    if (by) await this.email.send(by.email, 'team.declined', `${u.name} declined your invite`, [`Hello ${first(by.name)},`, `${u.name} won't be joining “${inv.team.name}” for ${a.title}. You can invite someone else.`]);
    return this.view(a, u);
  }

  /** Leave before the lock. The last member leaving removes the team. Parts you owned go back to unclaimed. */
  @Post('teams/:teamId/leave')
  @Can('team.join')
  async leave(@CurrentUser() u: AuthUser, @Param('teamId', ParseUUIDPipe) teamId: string) {
    const { a, team } = await this.myTeam(u, teamId);
    this.work.assertUnlocked(a);
    const sub = await this.db.submission.findFirst({ where: { assessmentId: a.id, teamId }, include: { _count: { select: { versions: true } } } });
    if (sub?._count.versions) throw new ApiException('CONFLICT', 'Your team has already submitted, so you can’t leave. Ask your faculty if the team needs to change.', HttpStatus.CONFLICT);
    await this.db.$transaction(async (tx) => {
      if (sub) {
        await tx.modulePart.updateMany({ where: { submissionId: sub.id, ownerId: u.id }, data: { ownerId: null } });
        await tx.declaration.deleteMany({ where: { submissionId: sub.id, userId: u.id } });
      }
      await tx.teamMember.delete({ where: { teamId_userId: { teamId, userId: u.id } } });
      if (team.members.length === 1) {
        if (sub) await tx.submission.delete({ where: { id: sub.id } });
        await tx.team.delete({ where: { id: teamId } });
      }
    });
    for (const m of team.members.filter((x) => x.userId !== u.id)) await this.email.send(m.user.email, 'team.left', `${u.name} left “${team.name}”`, [`Hello ${first(m.user.name)},`, `${u.name} left your team for ${a.title}. Any part they claimed now needs a new owner.`]);
    return this.view(a, u);
  }

  private async myTeam(u: AuthUser, teamId: string) {
    const team = await this.work.team(teamId);
    if (!team || !team.members.some((m) => m.userId === u.id)) throw forbidden('You are not on this team.');
    const { a } = await this.work.forStudent(u, team.assessmentId);
    return { a, team };
  }

  private async invite_(u: AuthUser, inviteId: string) {
    const inv = await this.db.teamInvite.findUnique({ where: { id: inviteId }, include: { team: true } });
    if (!inv || inv.inviteeId !== u.id) throw new ApiException('NOT_FOUND', 'Invite not found.', HttpStatus.NOT_FOUND);
    if (inv.status !== 'pending') throw new ApiException('CONFLICT', 'This invite is no longer open.', HttpStatus.CONFLICT);
    return inv;
  }
}
