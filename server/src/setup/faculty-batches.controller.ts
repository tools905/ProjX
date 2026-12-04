import { Body, Controller, Get, HttpStatus, Inject, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { AccountsService } from '../common/accounts.service';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException, forbidden } from '../common/errors';
import { parse } from '../common/zod';
import { env } from '../env';
import { ImportsService } from './imports.service';

/** Columns of the ProjX student template, in order. Header matching ignores case and punctuation. */
export const STUDENT_COLUMNS = [
  { key: 'name', label: 'Name', aliases: ['name', 'fullname', 'studentname'], required: true },
  { key: 'email', label: 'Email', aliases: ['email', 'emailid', 'emailaddress'], required: true },
  { key: 'uniId', label: 'University ID', aliases: ['universityid', 'uniid', 'studentid', 'rollno', 'rollnumber', 'id'], required: true },
  { key: 'admissionNo', label: 'Admission number', aliases: ['admissionnumber', 'admissionno', 'admno'], required: false },
  { key: 'gender', label: 'Gender', aliases: ['gender', 'sex'], required: false },
] as const;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Faculty add a batch: upload the student template into one of their courses (pilot, 2 Dec 2026).
 * Check first (row errors shown, nothing saved), then import: a new section named after the batch, accounts, welcome emails.
 * Gender is stored for records only; it is never sent to the AI.
 */
@Controller('v1/faculty/batches')
export class FacultyBatchesController {
  constructor(@Inject(DB) private db: Db, @Inject(ImportsService) private imports: ImportsService, @Inject(AccountsService) private accounts: AccountsService,
    @Inject(EmailService) private email: EmailService) {}

  @Get('template')
  @Can('assessment.manage')
  template(@Res() res: Response) {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([STUDENT_COLUMNS.map((c) => c.label), ['Asha Verma', 'asha.verma@demo.projx.in', 'U2025001', 'ADM-1042', 'Female']]);
    ws['!cols'] = STUDENT_COLUMNS.map(() => ({ wch: 26 }));
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    const help = XLSX.utils.aoa_to_sheet([['How to fill this in'], ['One student per row. Keep the header row.'], ['Name, Email and University ID are required. Use university emails.'], ['Admission number and Gender are optional. Gender is kept for records and is never used in marking.'], ['Delete the example row before uploading.']]);
    XLSX.utils.book_append_sheet(wb, help, 'Read me');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="projx-students-template.xlsx"');
    res.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  }

  private async course(u: AuthUser, courseId: string) {
    const c = await this.db.course.findUnique({ where: { id: courseId }, include: { staff: true, term: { include: { programme: { include: { institution: true } } } } } });
    if (!c || u.activeRole !== 'faculty' || !c.staff.some((s) => s.userId === u.id)) throw forbidden('This course is not assigned to you.');
    return c;
  }

  /** Reads the file and checks every row. `commit` = also import. */
  @Post()
  @Can('assessment.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async upload(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: unknown) {
    const v = parse(z.object({ courseId: z.string().uuid(), name: z.string().trim().min(2, 'Name the batch.').max(60), commit: z.enum(['true', 'false']).default('false') }), body);
    if (!file) throw new ApiException('VALIDATION', 'Choose the filled-in template (.xlsx or .csv).', HttpStatus.BAD_REQUEST);
    const c = await this.course(u, v.courseId);
    const { headers, rows } = this.imports.parseFile(file.originalname, file.buffer);
    const col = Object.fromEntries(STUDENT_COLUMNS.map((k) => [k.key, headers.find((h) => (k.aliases as readonly string[]).includes(norm(h))) ?? null]));
    const missing = STUDENT_COLUMNS.filter((k) => k.required && !col[k.key]).map((k) => k.label);
    if (missing.length) throw new ApiException('VALIDATION', `The file is missing these columns: ${missing.join(', ')}. Use the ProjX template.`, HttpStatus.BAD_REQUEST);
    const domains = c.term.programme.institution.domainAllowlist;
    const seen = new Set<string>(), seenId = new Set<string>();
    const checked = rows.map((r, i) => {
      const f = Object.fromEntries(STUDENT_COLUMNS.map((k) => [k.key, col[k.key] ? (r[col[k.key]!] ?? '').trim() : ''])) as Record<(typeof STUDENT_COLUMNS)[number]['key'], string>;
      f.email = f.email.toLowerCase();
      const errors: string[] = [];
      if (!f.name) errors.push('Name is empty');
      if (!EMAIL.test(f.email)) errors.push('Email is not valid');
      else if (!domains.includes(f.email.split('@')[1]!)) errors.push(`Use a university email (@${domains.join(', @')})`);
      if (!f.uniId) errors.push('University ID is empty');
      if (seen.has(f.email)) errors.push('Same email twice in the file');
      if (f.uniId && seenId.has(f.uniId.toUpperCase())) errors.push('Same University ID twice in the file');
      seen.add(f.email); seenId.add(f.uniId.toUpperCase());
      return { row: i + 2, ...f, errors };
    });
    const ok = checked.filter((r) => !r.errors.length);
    const result = { rows: checked.length, ready: ok.length, problems: checked.filter((r) => r.errors.length).map((r) => ({ row: r.row, name: r.name, email: r.email, errors: r.errors })) };
    if (v.commit !== 'true') return { ...result, imported: false };
    if (!ok.length) throw new ApiException('VALIDATION', 'No rows are ready to import.', HttpStatus.BAD_REQUEST);

    let section;
    try { section = await this.db.section.create({ data: { courseId: c.id, name: v.name, batch: v.name } }); }
    catch (e) { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ApiException('CONFLICT', `There is already a batch called “${v.name}” in ${c.code}.`, HttpStatus.CONFLICT); throw e; }
    const p = c.term.programme;
    for (let i = 0; i < ok.length; i += 5) {
      await Promise.all(ok.slice(i, i + 5).map(async (r) => {
        const { id, created } = await this.accounts.ensureUser({ institutionId: p.institutionId, email: r.email, name: r.name, rollNo: r.uniId.toUpperCase(), status: 'active', role: 'student', createAuth: true });
        if (!created) await this.accounts.ensureAuth(id, r.email, r.name);
        await Promise.all([
          this.db.user.update({ where: { id }, data: { admissionNo: r.admissionNo || undefined, gender: r.gender || undefined } }),
          this.accounts.member(id, 'student', p.id),
          this.db.enrolment.upsert({ where: { sectionId_userId: { sectionId: section.id, userId: id } }, create: { sectionId: section.id, userId: id }, update: { status: 'active' } }),
          this.email.send(r.email, 'welcome.student', `Welcome to ProjX: ${c.code} ${c.name}`, [
            `Hello ${r.name.split(' ')[0]},`, `${u.name} has added you to ${c.code} ${c.name} (${v.name}) on ProjX.`,
            'This is where you will see your projects, submit your work and get your results.', `Sign in with ${r.email}. We will email you a one-time code; there is no password.`,
          ], { label: 'Sign in to ProjX', url: `${env.WEB_ORIGIN}/login` }),
        ]);
      }));
    }
    return { ...result, imported: true, sectionId: section.id, added: ok.length };
  }
}
