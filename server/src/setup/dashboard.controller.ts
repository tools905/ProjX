import { Controller, Get, Inject } from '@nestjs/common';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ScopeService } from '../common/scope.service';

/** Programme dashboard (F-PROG-07) and faculty "My courses". Submission/viva/grade columns fill in from M3–M7. */
@Controller('v1')
export class DashboardController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService) {}

  @Get('programme/progress')
  @Can('programme.manage')
  async progress(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    const term = await this.scope.activeTerm(p.id);
    if (!term) return { programme: p.name, term: null, kpis: null, rows: [] };
    const [courses, expired, students] = await Promise.all([this.db.course.findMany({
      where: { termId: term.id }, orderBy: { code: 'asc' },
      include: {
        sections: { include: { _count: { select: { enrolments: { where: { status: 'active' } } } } } },
        staff: { include: { user: { select: { name: true } } } },
        outcomes: { select: { status: true } },
      },
    }),
    this.db.staffInvite.findMany({ where: { programmeId: p.id, status: 'pending', expiresAt: { lt: new Date() } } }),
    this.db.enrolment.findMany({ where: { status: 'active', section: { course: { termId: term.id } } }, distinct: ['userId'], select: { userId: true } }),
    ]);
    const overdue = !!term.gradingDueOn && term.gradingDueOn < new Date();
    const rows = courses.map((c) => {
      const enrolled = c.sections.reduce((s, x) => s + x._count.enrolments, 0);
      const cosPending = c.outcomes.filter((o) => o.status === 'proposed').length;
      return {
        id: c.id, code: c.code, name: c.name, archived: !!c.archivedAt, sections: c.sections.map((s) => s.name),
        faculty: c.staff.find((s) => s.isOwner)?.user.name ?? c.staff[0]?.user.name ?? null,
        enrolled, submitted: 0, vivaDone: 0, graded: 0, published: 0, // filled by M3–M7
        cos: { total: c.outcomes.length, pending: cosPending },
        overdue: overdue && enrolled > 0, // graded < enrolled after the due date; graded is 0 until M6
      };
    });
    const pct = (n: number) => (rows.length ? Math.round(n) : 0);
    // "Needs your attention": things only the admin can unblock, each with a one-click action in the UI.
    const owners = new Map(courses.map((c) => [c.id, c.staff.find((s) => s.isOwner)?.user.name ?? null]));
    const attention = [
      ...rows.filter((r) => r.cos.pending > 0).map((r) => ({ kind: 'co_approval' as const, courseId: r.id, title: `${r.code} ${r.name}: ${r.cos.pending} course outcome${r.cos.pending > 1 ? 's' : ''} waiting for approval`, detail: `Proposed by ${owners.get(r.id) ?? 'faculty'}` })),
      ...rows.filter((r) => !r.faculty).map((r) => ({ kind: 'unstaffed' as const, courseId: r.id, title: `${r.code} ${r.name}: no faculty assigned`, detail: `${r.enrolled} students waiting` })),
      ...expired.map((i) => ({ kind: 'invite_expired' as const, inviteId: i.id, title: `Invite to ${i.name} expired`, detail: `${i.email} · sent ${i.createdAt.toDateString()}` })),
      ...rows.filter((r) => r.overdue).map((r) => ({ kind: 'grading_overdue' as const, courseId: r.id, title: `${r.code} ${r.name}: grading overdue`, detail: `Due ${term.gradingDueOn?.toDateString()}` })),
    ];
    return {
      programme: p.name, term, attention,
      kpis: { courses: rows.length, students: students.length, submittedPct: pct(0), vivaPct: pct(0), gradedPct: pct(0), overdue: rows.filter((r) => r.overdue).length,
        cosPending: rows.filter((r) => r.cos.pending > 0).length, unstaffed: rows.filter((r) => !r.faculty).length },
      rows,
    };
  }

  @Get('faculty/courses')
  @Can('assessment.manage')
  async myCourses(@CurrentUser() u: AuthUser) {
    const courses = await this.db.course.findMany({
      where: { staff: { some: { userId: u.id } }, term: { status: 'active' }, archivedAt: null }, orderBy: { code: 'asc' },
      include: {
        term: { include: { programme: { select: { name: true } } } },
        sections: { include: { _count: { select: { enrolments: { where: { status: 'active' } } } } } },
        outcomes: { select: { status: true } },
        staff: { where: { userId: u.id } },
        assessments: { select: { status: true } },
      },
    });
    return {
      items: courses.map((c) => ({
        id: c.id, code: c.code, name: c.name, credits: c.credits, programme: c.term.programme.name, term: c.term.name, isOwner: c.staff[0]?.isOwner ?? false,
        sections: c.sections.map((s) => ({ name: s.name, batch: s.batch, students: s._count.enrolments })),
        students: c.sections.reduce((s, x) => s + x._count.enrolments, 0),
        cos: { total: c.outcomes.length, approved: c.outcomes.filter((o) => o.status === 'approved').length, pending: c.outcomes.filter((o) => o.status === 'proposed').length },
        assessments: { draft: c.assessments.filter((a) => a.status === 'draft').length, published: c.assessments.filter((a) => a.status !== 'draft').length }, toGrade: 0, // M6
      })),
    };
  }
}
