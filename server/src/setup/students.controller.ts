import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { studentEditSchema, studentSchema } from '@projx/shared';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { AccountsService } from '../common/accounts.service';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { EmailService } from '../common/email.service';
import { ScopeService } from '../common/scope.service';
import { env } from '../env';
import { parse } from '../common/zod';

/**
 * Section rosters (F-PROG-10). A "batch" is a cohort (e.g. CSE Sec A); adding a
 * student to a batch enrols them in every section of that batch in the active term.
 */
@Controller('v1/programme/students')
export class StudentsController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService, @Inject(AccountsService) private accounts: AccountsService, @Inject(EmailService) private email: EmailService) {}

  @Get()
  @Can('roster.manage')
  async list(@CurrentUser() u: AuthUser, @Query('q') q?: string) {
    const p = await this.scope.adminProgramme(u);
    const term = await this.scope.activeTerm(p.id);
    if (!term) return { batches: [] };
    const sections = await this.db.section.findMany({
      where: { course: { termId: term.id } },
      include: { course: { select: { code: true } }, enrolments: { where: { status: 'active' }, include: { user: true } } },
    });
    const batches = new Map<string, { name: string; section: string; courses: Set<string>; students: Map<string, { id: string; name: string; email: string; rollNo: string | null; status: string; lastLoginAt: Date | null }> }>();
    for (const s of sections) {
      const key = s.batch ?? s.name;
      const b = batches.get(key) ?? { name: key, section: s.name, courses: new Set<string>(), students: new Map() };
      b.courses.add(s.course.code);
      for (const e of s.enrolments) b.students.set(e.userId, { id: e.userId, name: e.user.name, email: e.user.email, rollNo: e.user.rollNo, status: e.user.status, lastLoginAt: e.user.lastLoginAt });
      batches.set(key, b);
    }
    const needle = q?.trim().toLowerCase();
    return {
      batches: [...batches.values()].map((b) => ({
        name: b.name, section: b.section, courses: [...b.courses].sort(),
        students: [...b.students.values()]
          .filter((s) => !needle || s.name.toLowerCase().includes(needle) || (s.rollNo ?? '').toLowerCase().includes(needle) || s.email.includes(needle))
          .sort((a, b) => (a.rollNo ?? '').localeCompare(b.rollNo ?? '')),
        total: b.students.size,
      })).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  @Post()
  @Can('roster.manage')
  async add(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const s = parse(studentSchema, body);
    const p = await this.scope.adminProgramme(u);
    await this.accounts.assertDomain(p.institutionId, s.email);
    const existing = await this.db.user.findUnique({ where: { email: s.email } });
    await this.assertRollFree(p.id, s.rollNo, existing?.id);
    const sections = await this.batchSections(p.id, s.batch);
    const { id } = await this.accounts.ensureUser({ institutionId: p.institutionId, email: s.email, name: s.name, rollNo: s.rollNo, status: 'active', role: 'student', createAuth: true });
    if (existing) await this.db.user.update({ where: { id }, data: { name: s.name, rollNo: s.rollNo } }); // re-added student: use the details just entered
    await this.accounts.member(id, 'student', p.id);
    for (const sec of sections) {
      await this.db.enrolment.upsert({ where: { sectionId_userId: { sectionId: sec.id, userId: id } }, create: { sectionId: sec.id, userId: id }, update: { status: 'active' } });
    }
    await this.email.send(s.email, 'invite.student', `You're on ProjX for ${p.name}`, [`Hello ${s.name},`, `${u.name} has added you to ProjX for ${p.name} (${s.batch}).`, 'Sign in with this email address. We will send you a one-time code.'],
      { label: 'Sign in to ProjX', url: `${env.WEB_ORIGIN}/login` });
    return { id };
  }

  @Patch(':id')
  @Can('roster.manage')
  async edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const s = parse(studentEditSchema, body);
    const p = await this.scope.adminProgramme(u);
    await this.ownStudent(p.id, id);
    await this.assertRollFree(p.id, s.rollNo, id);
    return this.db.user.update({ where: { id }, data: { name: s.name, rollNo: s.rollNo } });
  }

  /** Creates the sign-in account if needed and emails an invite (for students imported without invites). */
  @Post(':id/invite')
  @Can('roster.manage')
  async invite(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const p = await this.scope.adminProgramme(u);
    await this.ownStudent(p.id, id);
    const s = await this.db.user.findUniqueOrThrow({ where: { id } });
    await this.accounts.ensureAuth(s.id, s.email, s.name);
    await this.email.send(s.email, 'invite.student', `You're on ProjX for ${p.name}`, [`Hello ${s.name},`, `${u.name} has added you to ProjX for ${p.name}.`, 'Sign in with this email address. We will send you a one-time code.'],
      { label: 'Sign in to ProjX', url: `${env.WEB_ORIGIN}/login` });
    return { ok: true };
  }

  /** Soft remove from a batch: enrolments marked removed, history and audit kept. */
  @Delete(':id')
  @Can('roster.manage')
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('batch') batch: string) {
    const p = await this.scope.adminProgramme(u);
    await this.ownStudent(p.id, id);
    const sections = await this.batchSections(p.id, batch);
    const r = await this.db.enrolment.updateMany({ where: { userId: id, sectionId: { in: sections.map((s) => s.id) }, status: 'active' }, data: { status: 'removed' } });
    return { removed: r.count };
  }

  private async batchSections(programmeId: string, batch: string) {
    const term = await this.scope.activeTerm(programmeId);
    const sections = term ? await this.db.section.findMany({ where: { course: { termId: term.id }, OR: [{ batch }, { batch: null, name: batch }] } }) : [];
    if (!sections.length) throw new ApiException('VALIDATION', `Section ${batch} does not exist this term.`, HttpStatus.BAD_REQUEST);
    return sections;
  }

  private async assertRollFree(programmeId: string, rollNo: string, exceptId?: string) {
    const clash = await this.db.user.findFirst({ where: { rollNo, id: exceptId ? { not: exceptId } : undefined, memberships: { some: { scopeId: programmeId, role: 'student' } } } });
    if (clash) throw new ApiException('CONFLICT', `Roll number ${rollNo} is already used by ${clash.name}.`, HttpStatus.CONFLICT);
  }

  private async ownStudent(programmeId: string, id: string) {
    const m = await this.db.membership.findFirst({ where: { userId: id, scopeId: programmeId, role: 'student' } });
    if (!m) throw new ApiException('NOT_FOUND', 'Student not found in this programme.', HttpStatus.NOT_FOUND);
  }
}
