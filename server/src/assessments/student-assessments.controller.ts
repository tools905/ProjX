import { Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import { TEAM_OWN_PART_PCT, VIVA_FOCUS_LABEL, type VivaConfig } from '@projx/shared';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { AssessmentsService } from './assessments.service';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Student view: published assessments for their sections only. No faculty-only fields leave this controller. */
@Controller('v1/student/assessments')
export class StudentAssessmentsController {
  constructor(@Inject(DB) private db: Db, @Inject(AssessmentsService) private svc: AssessmentsService) {}

  private where(u: AuthUser) {
    return { status: { in: ['published', 'closed'] as ('published' | 'closed')[] }, sections: { some: { section: { enrolments: { some: { userId: u.id, status: 'active' as const } } } } } };
  }

  @Get()
  @Can('grade.viewOwn')
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.db.assessment.findMany({ where: this.where(u), include: { course: { select: { code: true, name: true } } }, orderBy: { dueAt: 'asc' } });
    return { items: rows.map((a) => ({ id: a.id, title: a.title, course: `${a.course.code} ${a.course.name}`, mode: a.mode, opensAt: iso(a.opensAt), dueAt: iso(a.dueAt), status: 'not_started' as const })) };
  }

  @Get(':id')
  @Can('grade.viewOwn')
  async brief(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.db.assessment.findFirst({
      where: { id, ...this.where(u) },
      include: { course: { include: { staff: { where: { isOwner: true }, include: { user: { select: { name: true } } } } } }, criteria: { orderBy: { position: 'asc' }, include: { courseOutcome: true } } },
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
      status: 'not_started' as const,
    };
  }
}
