import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { courseSchema, courseStaffSchema, termSchema } from '@projx/shared';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';

/** Term, courses, sections and staff assignment (F-PROG-02). */
@Controller('v1/programme')
export class TermController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService) {}

  @Get('term')
  @Can('programme.manage')
  async term(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    const term = await this.scope.activeTerm(p.id);
    if (!term) return { term: null, courses: [] };
    const courses = await this.db.course.findMany({
      where: { termId: term.id }, orderBy: { code: 'asc' },
      include: {
        sections: { orderBy: { name: 'asc' }, include: { _count: { select: { enrolments: { where: { status: 'active' } } } } } },
        staff: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });
    return {
      term,
      courses: courses.map((c) => ({
        id: c.id, code: c.code, name: c.name, credits: c.credits, archivedAt: c.archivedAt?.toISOString() ?? null,
        sections: c.sections.map((s) => ({ id: s.id, name: s.name, batch: s.batch, students: s._count.enrolments })),
        staff: c.staff.map((s) => ({ ...s.user, isOwner: s.isOwner })),
      })),
    };
  }

  @Post('term')
  @Can('programme.manage')
  async createTerm(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const t = parse(termSchema, body);
    const p = await this.scope.adminProgramme(u);
    await this.db.term.updateMany({ where: { programmeId: p.id, status: 'active' }, data: { status: 'closed' } });
    return this.db.term.create({ data: { programmeId: p.id, name: t.name, startsOn: new Date(t.startsOn), endsOn: new Date(t.endsOn), gradingDueOn: t.gradingDueOn ? new Date(t.gradingDueOn) : null, status: 'active' } });
  }

  @Patch('term/:id')
  @Can('programme.manage')
  async updateTerm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const t = parse(termSchema, body);
    const p = await this.scope.adminProgramme(u);
    const term = await this.db.term.findFirst({ where: { id, programmeId: p.id } });
    if (!term) throw new ApiException('NOT_FOUND', 'Term not found.', HttpStatus.NOT_FOUND);
    return this.db.term.update({ where: { id }, data: { name: t.name, startsOn: new Date(t.startsOn), endsOn: new Date(t.endsOn), gradingDueOn: t.gradingDueOn ? new Date(t.gradingDueOn) : null } });
  }

  @Post('courses')
  @Can('programme.manage')
  async createCourse(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const c = parse(courseSchema, body);
    const p = await this.scope.adminProgramme(u);
    const term = await this.scope.activeTerm(p.id);
    if (!term) throw new ApiException('CONFLICT', 'Set up the term first.', HttpStatus.CONFLICT);
    if (await this.db.course.findFirst({ where: { termId: term.id, code: c.code } })) {
      throw new ApiException('CONFLICT', `${c.code} already exists in this term.`, HttpStatus.CONFLICT);
    }
    const batchOf = await this.batchNames(term.id);
    return this.db.course.create({
      data: { termId: term.id, code: c.code, name: c.name, credits: c.credits,
        sections: { create: [...new Set(c.sections)].map((name) => ({ name, batch: batchOf.get(name) ?? null })) } },
    });
  }

  @Patch('courses/:id')
  @Can('programme.manage')
  async updateCourse(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const c = parse(courseSchema, body);
    const { course } = await this.scope.course(u, id);
    const batchOf = await this.batchNames(course.termId);
    const have = await this.db.section.findMany({ where: { courseId: id }, include: { _count: { select: { enrolments: true } } } });
    const want = new Set(c.sections);
    for (const s of have) {
      if (!want.has(s.name)) {
        if (s._count.enrolments) throw new ApiException('CONFLICT', `Section ${s.name} has students. Move them before removing it.`, HttpStatus.CONFLICT);
        await this.db.section.delete({ where: { id: s.id } });
      }
    }
    for (const name of want) if (!have.some((s) => s.name === name)) await this.db.section.create({ data: { courseId: id, name, batch: batchOf.get(name) ?? null } });
    return this.db.course.update({ where: { id }, data: { code: c.code, name: c.name, credits: c.credits } });
  }

  @Delete('courses/:id')
  @Can('programme.manage')
  async deleteCourse(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.scope.course(u, id);
    const n = await this.db.enrolment.count({ where: { section: { courseId: id }, status: 'active' } });
    if (n) throw new ApiException('CONFLICT', `This course has ${n} students. Remove them first.`, HttpStatus.CONFLICT);
    await this.db.course.delete({ where: { id } });
    return { ok: true };
  }

  @Put('courses/:id/staff')
  @Can('programme.manage')
  async setStaff(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { staff } = parse(courseStaffSchema, body);
    const { course } = await this.scope.course(u, id);
    const programmeId = course.term.programmeId;
    const ok = await this.db.membership.count({ where: { userId: { in: staff.map((s) => s.userId) }, role: 'faculty', scopeType: 'programme', scopeId: programmeId } });
    if (ok !== new Set(staff.map((s) => s.userId)).size) throw new ApiException('VALIDATION', 'Only faculty in this programme can be assigned.', HttpStatus.BAD_REQUEST);
    await this.db.$transaction([
      this.db.courseStaff.deleteMany({ where: { courseId: id } }),
      this.db.courseStaff.createMany({ data: staff.map((s) => ({ courseId: id, userId: s.userId, isOwner: s.isOwner })) }),
    ]);
    return { ok: true };
  }

  /** Section name → batch label, learned from existing sections in the term. */
  private async batchNames(termId: string) {
    const s = await this.db.section.findMany({ where: { course: { termId }, batch: { not: null } }, select: { name: true, batch: true } });
    return new Map(s.map((x) => [x.name, x.batch!]));
  }
}
