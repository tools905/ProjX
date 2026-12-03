import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { NUDGE_COOLDOWN_H } from '@projx/shared';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { env } from '../env';
import { QueueService } from '../queue/queue.service';
import { first, iso, ist, WorkService, type StudentAssessment } from './work.service';

export type RowStatus = 'no_team' | 'not_started' | 'in_progress' | 'submitted' | 'late' | 'needs_update' | 'failed';
export const ROW_LABEL: Record<RowStatus, string> = {
  no_team: 'No team', not_started: 'Not started', in_progress: 'Working on it', submitted: 'Submitted', late: 'Submitted late', needs_update: 'Needs update', failed: 'Processing failed',
};

/** Per-student submission status (F-SUB-07), nudges (BR-50) and the scheduled sweep (auto team lock + 48 h reminder). */
@Injectable()
export class TrackerService implements OnModuleInit {
  private log = new Logger('Tracker');
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(EmailService) private email: EmailService, @Inject(QueueService) private q: QueueService) {}

  async onModuleInit() {
    await this.q.register('assessments.sweep', () => this.sweep());
    await this.q.schedule('assessments.sweep', '* * * * *');
  }

  async rows(a: StudentAssessment) {
    const [roster, members, subs, nudges] = await Promise.all([
      this.work.roster(a),
      this.db.teamMember.findMany({ where: { assessmentId: a.id }, include: { team: true } }),
      this.db.submission.findMany({ where: { assessmentId: a.id }, include: { versions: { orderBy: { number: 'desc' }, take: 1 }, files: { select: { id: true }, take: 1 } } }),
      this.db.nudge.groupBy({ by: ['userId'], where: { assessmentId: a.id }, _max: { createdAt: true } }),
    ]);
    const teamOf = new Map(members.map((m) => [m.userId, m.team]));
    const subOf = new Map(subs.map((s) => [s.ownerKey, s]));
    const last = new Map(nudges.map((n) => [n.userId, n._max.createdAt]));
    const cooldown = Date.now() - NUDGE_COOLDOWN_H * 36e5;
    return roster.map(({ user, section }) => {
      const team = teamOf.get(user.id) ?? null;
      const s = subOf.get(a.mode === 'team' ? team?.id ?? '-' : user.id);
      const v = s?.versions[0];
      let status: RowStatus = a.mode === 'team' && !team ? 'no_team' : !s ? 'not_started' : !v ? (s.files.length || Object.keys(s.answers as object).length ? 'in_progress' : 'not_started') : 'submitted';
      if (v) status = s!.processing === 'failed' ? 'failed' : s!.needsUpdate ? 'needs_update' : v.late ? 'late' : 'submitted';
      const lastNudged = last.get(user.id) ?? null;
      return {
        id: user.id, name: user.name, roll: user.rollNo, section, team: team?.name ?? null, status, label: ROW_LABEL[status],
        submittedAt: iso(v?.submittedAt), receipt: v?.receiptCode ?? null, lateDays: v?.lateDays ?? 0, note: s?.processing === 'failed' ? s.processingNote : null,
        lastNudgedAt: iso(lastNudged), canNudge: status !== 'submitted' && status !== 'late' && (!lastNudged || lastNudged.getTime() < cooldown),
      };
    });
  }

  /** Sends one nudge per student, worded for where they are. Returns who was skipped by the cooldown. */
  async nudge(a: StudentAssessment, userIds: string[], kind: string, sentBy: string | null) {
    const rows = (await this.rows(a)).filter((r) => userIds.includes(r.id));
    let sent = 0;
    for (const r of rows) {
      if (sentBy && !r.canNudge) continue;
      const user = await this.db.user.findUniqueOrThrow({ where: { id: r.id } });
      const due = ist(a.dueAt!);
      const what = r.status === 'no_team' ? `You are not on a team yet for ${a.title}. ${a.teamsLocked ? 'Teams are locked, so your faculty will place you. Reply to them if you have a preference.' : 'Create a team or accept an invite before teams lock.'}`
        : r.status === 'needs_update' ? `Your faculty asked for something new in ${a.title}. Please update your submission before ${due}.`
        : r.status === 'failed' ? `We could not process your submission for ${a.title}. Please upload it again.`
        : `${a.title} is due ${due}. ${r.status === 'in_progress' ? 'You have started, but nothing is submitted yet.' : 'Nothing is submitted yet.'}`;
      await this.email.send(user.email, `nudge.${kind}`, kind === 'deadline_48h' ? `Due in 2 days: ${a.title}` : `Reminder: ${a.title}`, [`Hello ${first(user.name)},`, what],
        { label: 'Open the assessment', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}` });
      await this.db.nudge.create({ data: { assessmentId: a.id, userId: r.id, kind, sentBy } });
      sent++;
    }
    return { sent, skipped: rows.length - sent };
  }

  /**
   * Every minute (pg-boss schedule). Idempotent:
   * 1. teams lock at the lock date (once; a manual unlock afterwards stays unlocked) and faculty get the list of students without a team;
   * 2. 48 h before the due date, students with nothing submitted get one reminder when auto nudges are on.
   */
  async sweep() {
    const now = new Date();
    const toLock = await this.db.assessment.findMany({ where: { status: 'published', mode: 'team', autoLockedAt: null, teamLockAt: { lte: now } }, select: { id: true } });
    for (const { id } of toLock) {
      const claimed = await this.db.assessment.updateMany({ where: { id, autoLockedAt: null }, data: { teamsLocked: true, autoLockedAt: now } });
      if (!claimed.count) continue;
      const a = await this.work.forFacultyAny(id);
      const loose = (await this.rows(a)).filter((r) => r.status === 'no_team');
      for (const f of this.work.staffEmails(a)) {
        await this.email.send(f.email, 'teams.locked', `Teams locked: ${a.title}`, [
          `Hello ${first(f.name)},`, `Teams for ${a.title} are now locked.`,
          loose.length ? `${loose.length} student${loose.length > 1 ? 's are' : ' is'} not on a team: ${loose.slice(0, 10).map((r) => r.name).join(', ')}${loose.length > 10 ? '…' : ''}. Please place them.` : 'Every student is on a team.',
        ], { label: 'Open teams', url: `${env.WEB_ORIGIN}/faculty/assessments/${a.id}/students?tab=teams` });
      }
      this.log.log(`locked teams for ${id}`);
    }
    const soon = await this.db.assessment.findMany({ where: { status: 'published', autoNudges: true, dueAt: { gt: now, lte: new Date(now.getTime() + 48 * 36e5) } }, select: { id: true } });
    for (const { id } of soon) {
      const a = await this.work.forFacultyAny(id);
      const done = new Set((await this.db.nudge.findMany({ where: { assessmentId: id, kind: 'deadline_48h' }, select: { userId: true } })).map((n) => n.userId));
      const due = (await this.rows(a)).filter((r) => ['no_team', 'not_started', 'in_progress'].includes(r.status) && !done.has(r.id)).map((r) => r.id);
      if (due.length) await this.nudge(a, due, 'deadline_48h', null);
    }
    // 3. At the deadline, start AI evaluation of every submitted project (once per assessment).
    const due = await this.db.assessment.findMany({ where: { status: 'published', autoEvaluatedAt: null, dueAt: { lte: now } }, select: { id: true } });
    for (const { id } of due) {
      const claimed = await this.db.assessment.updateMany({ where: { id, autoEvaluatedAt: null }, data: { autoEvaluatedAt: now } });
      if (claimed.count) await this.q.send('eval.deadline', { assessmentId: id, ownerId: 'system' });
    }
    return { locked: toLock.length, reminded: soon.length, evaluating: due.length };
  }
}
