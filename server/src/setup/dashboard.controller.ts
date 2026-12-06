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
    // Students per course who submitted, were marked, and have results published (they showed 0 for every course, 6 Dec 2026).
    const subs = await this.db.submission.findMany({
      where: { versions: { some: {} }, assessment: { courseId: { in: courses.map((c) => c.id) } } },
      select: { id: true, userId: true, teamId: true, assessment: { select: { courseId: true, resultsPublishedAt: true } } },
    });
    const members = await this.db.teamMember.findMany({ where: { teamId: { in: subs.flatMap((s) => (s.teamId ? [s.teamId] : [])) } }, select: { teamId: true, userId: true } });
    const done = new Set((await this.db.evaluation.findMany({ where: { submissionId: { in: subs.map((s) => s.id) }, current: true, state: 'done' }, select: { submissionId: true } })).map((e) => e.submissionId));
    const count = new Map<string, { submitted: Set<string>; graded: Set<string>; published: Set<string> }>();
    for (const s of subs) {
      const people = s.teamId ? members.filter((m) => m.teamId === s.teamId).map((m) => m.userId) : s.userId ? [s.userId] : [];
      const c = count.get(s.assessment.courseId) ?? { submitted: new Set<string>(), graded: new Set<string>(), published: new Set<string>() };
      for (const p of people) {
        c.submitted.add(p);
        if (done.has(s.id)) c.graded.add(p);
        if (done.has(s.id) && s.assessment.resultsPublishedAt) c.published.add(p);
      }
      count.set(s.assessment.courseId, c);
    }
    const rows = courses.map((c) => {
      const n = count.get(c.id);
      const enrolled = c.sections.reduce((s, x) => s + x._count.enrolments, 0);
      const cosPending = c.outcomes.filter((o) => o.status === 'proposed').length;
      return {
        id: c.id, code: c.code, name: c.name, archived: !!c.archivedAt, sections: c.sections.map((s) => s.name),
        faculty: c.staff.find((s) => s.isOwner)?.user.name ?? c.staff[0]?.user.name ?? null,
        enrolled, submitted: n?.submitted.size ?? 0, vivaDone: 0, graded: n?.graded.size ?? 0, published: n?.published.size ?? 0, // viva comes later
        cos: { total: c.outcomes.length, pending: cosPending },
        overdue: overdue && enrolled > (n?.graded.size ?? 0), // students still ungraded after the grading due date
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
      kpis: { courses: rows.length, students: students.length,
        submittedPct: pct(students.length ? (100 * rows.reduce((s, r) => s + r.submitted, 0)) / Math.max(1, rows.reduce((s, r) => s + r.enrolled, 0)) : 0), vivaPct: pct(0),
        gradedPct: pct(students.length ? (100 * rows.reduce((s, r) => s + r.graded, 0)) / Math.max(1, rows.reduce((s, r) => s + r.enrolled, 0)) : 0), overdue: rows.filter((r) => r.overdue).length,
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
