import { Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import { TEAM_OWN_PART_PCT, VIVA_FOCUS_LABEL, type VivaConfig } from '@projx/shared';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { AssessmentsService } from './assessments.service';
import { SubmissionService } from '../submissions/submission.service';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Student view: published assessments for their sections only. No faculty-only fields leave this controller. */
@Controller('v1/student/assessments')
export class StudentAssessmentsController {
  constructor(@Inject(DB) private db: Db, @Inject(AssessmentsService) private svc: AssessmentsService, @Inject(SubmissionService) private subs: SubmissionService) {}

  private where(u: AuthUser) {
    return { status: { in: ['published', 'closed'] as ('published' | 'closed')[] }, sections: { some: { section: { enrolments: { some: { userId: u.id, status: 'active' as const } } } } } };
  }

  /** Where the student stands and the one thing to do next (journey: brief → team → submit → checks → viva → graded). */
  private async progress(u: AuthUser, a: { id: string; mode: string; teamsLocked: boolean; resultsPublishedAt: Date | null; dueAt: Date | null; viva?: unknown; deliverables?: { id: string; required: boolean }[] }) {
    // One round of queries in parallel (the database is far away; sequential calls made pages feel slow).
    const subInclude = { versions: { orderBy: { number: 'desc' as const }, take: 1 }, _count: { select: { files: true } }, files: { select: { itemId: true } } };
    const [team, invites] = await Promise.all([
      a.mode === 'team' ? this.db.team.findFirst({ where: { assessmentId: a.id, members: { some: { userId: u.id } } }, select: { id: true, name: true } }) : null,
      a.mode === 'team' ? this.db.teamInvite.count({ where: { inviteeId: u.id, status: 'pending', team: { assessmentId: a.id } } }) : 0,
    ]);
    const sub = await this.db.submission.findUnique({ where: { assessmentId_ownerKey: { assessmentId: a.id, ownerKey: team?.id ?? u.id } }, include: subInclude });
    const v = sub?.versions[0];
    const released = !!v && !!sub && await this.subs.released(sub.id, a.resultsPublishedAt);
    const status = v ? 'submitted' as const : sub && (sub._count.files || Object.keys(sub.answers as object).length) ? 'in_progress' as const : 'not_started' as const;
    const next = a.mode === 'team' && !team ? (invites ? 'You have a team invite' : a.teamsLocked ? 'Waiting for faculty to place you on a team' : 'Form or join a team')
      : released ? 'Results are out' : sub?.needsUpdate ? 'Update needed' : sub?.processing === 'failed' ? 'Upload again' : v ? (sub!.status === 'draft' ? 'Replacing: submit again' : 'Submitted') : 'Submit your work';
    // AI evaluation progress (no marks): scheduled at the deadline → queued → evaluating % → done.
    const evaluation = v && sub ? await this.subs.evaluationProgress(a.id, sub.id, released, a.dueAt) : null;
    // F-VIVA-05: the AI viva is a step of every flow that has it: Submit → AI evaluation → AI viva → Results.
    const vivaOn = !!(a.viva as { enabled?: boolean } | null)?.enabled;
    const vs = vivaOn && v ? await this.db.vivaSession.findFirst({ where: { assessmentId: a.id, userId: u.id, practice: false, status: { not: 'superseded' } }, orderBy: { version: 'desc' }, select: { status: true, closesAt: true } }) : null;
    const viva = vivaOn ? { status: !v ? 'not_submitted' : vs?.status === 'scheduled' || !vs ? 'pending' : vs.status, closesAt: vs?.closesAt?.toISOString() ?? null } : null;
    const vivaDone = !viva || viva.status === 'done' || viva.status === 'missed';
    const nextText = next === 'Submitted' && evaluation && !released
      ? (evaluation.state === 'done' && viva && !vivaDone ? (viva.status === 'open' ? 'AI viva ready · take it now' : viva.status === 'in_progress' ? 'AI viva started · rejoin' : 'AI evaluation done · your viva is opening')
        : evaluation.state === 'done' ? `${viva?.status === 'done' ? 'AI viva done · ' : ''}waiting for faculty to publish`
        : evaluation.state === 'running' ? `AI evaluating · ${evaluation.pct}%`
        : evaluation.state === 'queued' ? `In the AI queue · #${evaluation.position}`
        : evaluation.state === 'failed' ? 'AI evaluation will be retried' : 'Waiting for AI evaluation')
      : next;
    // Draft progress for the Kanban: share of the required items (all items when none is required) that have something in them.
    const items = (a.deliverables ?? []).some((d) => d.required) ? a.deliverables!.filter((d) => d.required) : (a.deliverables ?? []);
    const answers = (sub?.answers ?? {}) as Record<string, unknown>;
    const filled = items.filter((d) => sub?.files.some((f) => f.itemId === d.id) || (answers[d.id] != null && answers[d.id] !== '')).length;
    const complete = v ? 100 : items.length ? Math.round((filled / items.length) * 100) : 0;
    return { status, next: nextText, complete, viva, submittedAt: v ? v.submittedAt.toISOString() : null, team: team?.name ?? null, receipt: v?.receiptCode ?? null, late: v?.late ?? false, evaluation,
      // 0 team · 1 submit · 2 AI evaluation · 3 AI viva (only with the viva on) · 4 results.
      step: !v ? (a.mode === 'team' && !team ? 0 : 1) : released ? 4 : evaluation?.state !== 'done' ? 2 : vivaDone ? 4 : 3 };
  }

  @Get()
  @Can('grade.viewOwn')
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.db.assessment.findMany({ where: this.where(u), include: { course: { select: { code: true, name: true } }, deliverables: { where: { removedAt: null }, select: { id: true, required: true } } }, orderBy: { dueAt: 'asc' } });
    return { items: await Promise.all(rows.map(async (a) => ({ id: a.id, title: a.title, kind: a.kind, course: `${a.course.code} ${a.course.name}`, mode: a.mode, opensAt: iso(a.opensAt), dueAt: iso(a.dueAt), ...(await this.progress(u, a)) }))) };
  }

  @Get(':id')
  @Can('grade.viewOwn')
  async brief(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.db.assessment.findFirst({
      where: { id, ...this.where(u) },
      include: { course: { include: { staff: { where: { isOwner: true }, include: { user: { select: { name: true } } } } } }, criteria: { orderBy: { position: 'asc' }, include: { courseOutcome: true } }, deliverables: { where: { removedAt: null }, orderBy: { position: 'asc' } } },
    });
    if (!a) throw new ApiException('NOT_FOUND', 'This assessment is not available to you.', HttpStatus.NOT_FOUND);
    const viva = this.svc.viva(a) as VivaConfig;
    const late = a.latePolicy as { allowed: boolean; graceDays: number; penaltyPctPerDay: number } | null;
    return {
      id: a.id, title: a.title, kind: a.kind, mode: a.mode, brief: a.brief, weightPct: a.weightPct,
      course: { code: a.course.code, name: a.course.name, faculty: a.course.staff[0]?.user.name ?? null },
      opensAt: iso(a.opensAt), dueAt: iso(a.dueAt), teamLockAt: iso(a.teamLockAt), team: a.mode === 'team' ? { min: a.teamMin, max: a.teamMax } : null,
      late: !late || !late.allowed ? 'Late submissions are not accepted.' : `Accepted up to ${late.graceDays} day${late.graceDays === 1 ? '' : 's'} late, with ${late.penaltyPctPerDay}% off for each day.`,
      rubric: a.criteria.map((c) => ({ name: c.name, description: c.description, marks: c.marks, co: c.courseOutcome ? { code: c.courseOutcome.code, statement: c.courseOutcome.statement } : null, levels: c.levels })),
      viva: {
        lengthMin: viva.lengthMin, questions: viva.questions, focus: viva.focus.map((f) => VIVA_FOCUS_LABEL[f]), requireCamera: viva.requireCamera,
        ownPartPct: a.mode === 'team' ? TEAM_OWN_PART_PCT : null,
      },
      submit: a.deliverables.map((d) => ({ kind: d.kind, label: d.label, help: d.help, required: d.required })),
      progress: await this.progress(u, a),
    };
  }
}
