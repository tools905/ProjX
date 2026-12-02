import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException } from '../common/errors';
import { parse } from '../common/zod';
import { env } from '../env';
import { TrackerService } from './tracker.service';
import { first, iso, WorkService } from './work.service';

/** Faculty: submission tracker, nudges, team lock, placing students without a team, settling disputes (F-SUB-07, F-TEAM-02, BR-11). */
@Controller('v1/assessments/:id')
export class FacultyWorkController {
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(TrackerService) private tracker: TrackerService,
    @Inject(EmailService) private email: EmailService) {}

  @Get('tracker')
  @Can('submission.track')
  async track(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.work.forFaculty(u, id);
    const rows = await this.tracker.rows(a);
    const count = (...s: string[]) => rows.filter((r) => s.includes(r.status)).length;
    return {
      id: a.id, title: a.title, mode: a.mode, status: a.status, dueAt: iso(a.dueAt), course: `${a.course.code} ${a.course.name}`, autoNudges: a.autoNudges,
      kpis: { students: rows.length, submitted: count('submitted', 'late', 'needs_update', 'failed'), late: count('late'), notSubmitted: count('no_team', 'not_started', 'in_progress'), stuck: count('failed') },
      rows,
    };
  }

  @Post('nudges')
  @Can('nudge.send')
  async nudge(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { userIds } = parse(z.object({ userIds: z.array(z.string().uuid()).min(1).max(500) }), body);
    const a = await this.work.forFaculty(u, id);
    if (a.status === 'draft') throw new ApiException('CONFLICT', 'Publish the assessment first.', HttpStatus.CONFLICT);
    return this.tracker.nudge(a, userIds, 'manual', u.id);
  }

  @Get('teams')
  @Can('team.manage')
  async teams(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.work.forFaculty(u, id);
    const [teams, roster, subs] = await Promise.all([
      this.db.team.findMany({ where: { assessmentId: id }, include: { members: { include: { user: true }, orderBy: { joinedAt: 'asc' } } }, orderBy: { name: 'asc' } }),
      this.work.roster(a),
      this.db.submission.findMany({ where: { assessmentId: id, teamId: { not: null } }, include: { parts: { include: { owner: true, reviews: true }, orderBy: { position: 'asc' } }, _count: { select: { versions: true } } } }),
    ]);
    const section = new Map(roster.map((r) => [r.user.id, r.section]));
    const placed = new Set(teams.flatMap((t) => t.members.map((m) => m.userId)));
    const names = new Map(roster.map((r) => [r.user.id, r.user.name]));
    return {
      id: a.id, title: a.title, locked: a.teamsLocked, lockAt: iso(a.teamLockAt), min: a.teamMin, max: a.teamMax, crossSection: a.crossSectionTeams,
      teams: teams.map((t) => {
        const s = subs.find((x) => x.teamId === t.id);
        return {
          id: t.id, name: t.name, submitted: !!s?._count.versions,
          members: t.members.map((m) => ({ id: m.userId, name: m.user.name, roll: m.user.rollNo, section: section.get(m.userId) ?? '—' })),
          parts: (s?.parts ?? []).map((p) => ({ id: p.id, name: p.name, owner: p.owner?.name ?? null })),
          disputes: (s?.parts ?? []).flatMap((p) => p.reviews.filter((r) => r.verdict === 'dispute' && !r.resolvedAt).map((r) => ({
            id: r.id, part: p.name, owner: p.owner?.name ?? '—', ownerId: p.ownerId, by: names.get(r.reviewerId) ?? 'Former member', reason: r.reason,
          }))),
        };
      }),
      unassigned: roster.filter((r) => !placed.has(r.user.id)).map((r) => ({ id: r.user.id, name: r.user.name, roll: r.user.rollNo, section: r.section })),
    };
  }

  @Post('teams/lock')
  @Can('team.manage')
  async lock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { locked } = parse(z.object({ locked: z.boolean() }), body);
    const a = await this.work.forFaculty(u, id);
    if (a.mode !== 'team') throw new ApiException('CONFLICT', 'This is individual work.', HttpStatus.CONFLICT);
    // Locking by hand also counts as the lock date being handled, so the scheduler won't re-lock after an unlock.
    await this.db.assessment.update({ where: { id }, data: { teamsLocked: locked, autoLockedAt: a.autoLockedAt ?? new Date() } });
    if (locked) await this.db.teamInvite.updateMany({ where: { status: 'pending', team: { assessmentId: id } }, data: { status: 'cancelled' } });
    return this.teams(u, id);
  }

  /** Faculty change membership (BR-09): place a student without a team, or move one out. */
  @Post('teams/:teamId/members')
  @Can('team.manage')
  async place(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('teamId', ParseUUIDPipe) teamId: string, @Body() body: unknown) {
    const { userId } = parse(z.object({ userId: z.string().uuid() }), body);
    const a = await this.work.forFaculty(u, id);
    const team = await this.work.team(teamId);
    if (!team || team.assessmentId !== id) throw new ApiException('NOT_FOUND', 'Team not found.', HttpStatus.NOT_FOUND);
    const student = (await this.work.roster(a)).find((r) => r.user.id === userId);
    if (!student) throw new ApiException('VALIDATION', 'This student is not in the assessment’s sections.', HttpStatus.BAD_REQUEST);
    if (await this.db.teamMember.findUnique({ where: { assessmentId_userId: { assessmentId: id, userId } } })) throw new ApiException('CONFLICT', `${student.user.name} is already on a team.`, HttpStatus.CONFLICT);
    if (team.members.length >= a.teamMax!) throw new ApiException('CONFLICT', `“${team.name}” already has ${a.teamMax} members, the most allowed.`, HttpStatus.CONFLICT);
    await this.db.$transaction([
      this.db.teamMember.create({ data: { teamId, assessmentId: id, userId, addedBy: u.id } }),
      this.db.teamInvite.updateMany({ where: { inviteeId: userId, status: 'pending', team: { assessmentId: id } }, data: { status: 'cancelled' } }),
    ]);
    await this.email.send(student.user.email, 'team.placed', `You are on “${team.name}”`, [
      `Hello ${first(student.user.name)},`, `${u.name} placed you on “${team.name}” for ${a.title}, with ${team.members.map((m) => m.user.name).join(', ')}.`, 'Claim your part before your team submits.',
    ], { label: 'Open the assessment', url: `${env.WEB_ORIGIN}/student/assessments/${id}` });
    return this.teams(u, id);
  }

  @Delete('teams/:teamId/members/:userId')
  @Can('team.manage')
  async unplace(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('teamId', ParseUUIDPipe) teamId: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.work.forFaculty(u, id);
    const sub = await this.db.submission.findFirst({ where: { assessmentId: id, teamId } });
    await this.db.$transaction(async (tx) => {
      if (sub) {
        await tx.modulePart.updateMany({ where: { submissionId: sub.id, ownerId: userId }, data: { ownerId: null } });
        await tx.declaration.deleteMany({ where: { submissionId: sub.id, userId } });
      }
      await tx.teamMember.deleteMany({ where: { teamId, userId } });
    });
    return this.teams(u, id);
  }

  /** Settle a dispute: keep the claim, or give the part to another member. Everyone on the team is told. */
  @Post('disputes/:reviewId')
  @Can('team.manage')
  async resolve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('reviewId', ParseUUIDPipe) reviewId: string, @Body() body: unknown) {
    const v = parse(z.object({ action: z.enum(['keep', 'reassign']), ownerId: z.string().uuid().optional() }), body);
    const a = await this.work.forFaculty(u, id);
    const r = await this.db.claimReview.findUnique({ where: { id: reviewId }, include: { part: { include: { owner: true, submission: true } } } });
    if (!r || r.part.submission.assessmentId !== id) throw new ApiException('NOT_FOUND', 'Dispute not found.', HttpStatus.NOT_FOUND);
    const team = (await this.work.team(r.part.submission.teamId!))!;
    let resolution = `Faculty kept ${r.part.owner ? `${r.part.owner.name}’s` : 'the'} claim.`;
    if (v.action === 'reassign') {
      const to = team.members.find((m) => m.userId === v.ownerId);
      if (!to) throw new ApiException('VALIDATION', 'Choose a member of this team.', HttpStatus.BAD_REQUEST);
      resolution = `Faculty gave “${r.part.name}” to ${to.user.name}.`;
      await this.db.modulePart.update({ where: { id: r.partId }, data: { ownerId: to.userId } });
    }
    await this.db.claimReview.updateMany({ where: { partId: r.partId, verdict: 'dispute', resolvedAt: null }, data: { resolvedAt: new Date(), resolvedBy: u.id, resolution } });
    for (const m of team.members) await this.email.send(m.user.email, 'claim.resolved', `Claim settled: “${r.part.name}”`, [`Hello ${first(m.user.name)},`, `${resolution} (${a.title})`]);
    return this.teams(u, id);
  }
}
