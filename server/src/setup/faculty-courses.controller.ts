import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { courseDeleteSchema, facultyCourseSchema } from '@projx/shared';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';

/**
 * Faculty course settings (F-PROG-12): edit name and credits, archive, restore, or delete permanently.
 * Faculty cannot create courses; the programme admin does (F-PROG-02). Every change is audited by AuditInterceptor.
 */
@Controller('v1/faculty/courses')
export class FacultyCoursesController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService) {}

  /** Every course this faculty member teaches in the active term, archived ones included, with what a delete would remove. */
  @Get('manage')
  @Can('course.configure')
  async list(@CurrentUser() u: AuthUser) {
    const courses = await this.db.course.findMany({
      where: { staff: { some: { userId: u.id } }, term: { status: 'active' } }, orderBy: { code: 'asc' },
      include: {
        term: { select: { name: true } },
        staff: true,
        sections: { orderBy: { name: 'asc' }, include: { _count: { select: { enrolments: { where: { status: 'active' } } } } } },
        outcomes: { select: { status: true } },
        assessments: { select: { status: true, resultsPublishedAt: true, _count: { select: { submissions: true } } } },
      },
    });
    return {
      items: courses.map((c) => {
        const owner = c.staff.some((s) => s.isOwner);
        return {
          id: c.id, code: c.code, name: c.name, credits: c.credits, term: c.term.name,
          archivedAt: c.archivedAt?.toISOString() ?? null,
          canConfigure: !owner || c.staff.some((s) => s.userId === u.id && s.isOwner),
          sections: c.sections.map((s) => ({ name: s.name, batch: s.batch, students: s._count.enrolments })),
          students: c.sections.reduce((n, s) => n + s._count.enrolments, 0),
          outcomes: c.outcomes.length,
          assessments: {
            total: c.assessments.length, live: c.assessments.filter((a) => a.status !== 'draft').length,
            published: c.assessments.filter((a) => a.resultsPublishedAt).length,
            submissions: c.assessments.reduce((n, a) => n + a._count.submissions, 0),
          },
        };
      }),
    };
  }

  @Patch(':id')
  @Can('course.configure')
  async update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const c = parse(facultyCourseSchema, body);
    await this.scope.ownedCourse(u, id);
    const r = await this.db.course.update({ where: { id }, data: { name: c.name, credits: c.credits } });
    return { id: r.id, name: r.name, credits: r.credits };
  }

  /** Hide the course from faculty dashboards. Students, assessments, marks and grievances are all kept. */
  @Post(':id/archive')
  @Can('course.configure')
  async archive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const c = await this.scope.ownedCourse(u, id);
    if (c.archivedAt) throw new ApiException('CONFLICT', `${c.code} is already archived.`, HttpStatus.CONFLICT);
    const r = await this.db.course.update({ where: { id }, data: { archivedAt: new Date(), archivedBy: u.id } });
    return { id: r.id, archivedAt: r.archivedAt };
  }

  @Post(':id/restore')
  @Can('course.configure')
  async restore(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const c = await this.scope.ownedCourse(u, id);
    if (!c.archivedAt) throw new ApiException('CONFLICT', `${c.code} is not archived.`, HttpStatus.CONFLICT);
    await this.db.course.update({ where: { id }, data: { archivedAt: null, archivedBy: null } });
    return { id, archivedAt: null };
  }

  /**
   * Permanent delete: removes the course with its sections, enrolments, outcomes, assessments, submissions,
   * evaluations and grievances (all cascade). The caller must type the course code. Student accounts stay.
   * The audit entry keeps what was removed.
   */
  @Delete(':id')
  @Can('course.configure')
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { confirm } = parse(courseDeleteSchema, body);
    const c = await this.scope.ownedCourse(u, id);
    if (confirm.toUpperCase() !== c.code.toUpperCase()) throw new ApiException('VALIDATION', `Type ${c.code} to confirm.`, HttpStatus.BAD_REQUEST);
    const [students, assessments, submissions] = await Promise.all([
      this.db.enrolment.count({ where: { section: { courseId: id } } }),
      this.db.assessment.count({ where: { courseId: id } }),
      this.db.submission.count({ where: { assessment: { courseId: id } } }),
    ]);
    await this.db.course.delete({ where: { id } });
    return { ok: true, deleted: { code: c.code, name: c.name, enrolments: students, assessments, submissions } };
  }
}
