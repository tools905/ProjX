import { Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException, forbidden } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';
import { ReportsService } from './reports.service';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Today's date in India (IST), for export file names. */
export const day = () => new Date(Date.now() + 330 * 6e4).toISOString().slice(0, 10);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export function sendXlsx(res: Response, name: string, buf: Buffer) {
  res.setHeader('Content-Type', XLSX_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  res.send(buf);
}

/** Programme manager: see everything in the programme and download it (read-only). */
@Controller('v1/programme/overview')
export class OversightController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService, @Inject(ReportsService) private reports: ReportsService) {}

  @Get()
  @Can('report.programme')
  async overview(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    return { programme: p.name, ...(await this.reports.oversight(p.id)) };
  }

  /** Read-only ranking of one assessment in this programme. */
  @Get('assessments/:id')
  @Can('report.programme')
  async ranking(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const p = await this.scope.adminProgramme(u);
    const a = await this.db.assessment.findUnique({ where: { id }, include: { course: { include: { term: true } } } });
    if (!a) throw new ApiException('NOT_FOUND', 'Assessment not found.', HttpStatus.NOT_FOUND);
    if (a.course.term.programmeId !== p.id) throw forbidden('This assessment is not in your programme.');
    return { id: a.id, title: a.title, course: `${a.course.code} ${a.course.name}`, published: a.resultsPublishedAt?.toISOString() ?? null, ...(await this.reports.ranking(id)) };
  }

  /** Excel: one table (`only`) or everything, with one ranking sheet per assessment. */
  @Get('export')
  @Can('report.programme')
  async export(@CurrentUser() u: AuthUser, @Query() q: unknown, @Res() res: Response) {
    const { only } = parse(z.object({ only: z.enum(['all', 'faculty', 'batches', 'rankings', 'grievances', 'learning']).default('all') }), q);
    const p = await this.scope.adminProgramme(u);
    const o = await this.reports.oversight(p.id);
    const sheets: { name: string; rows: Record<string, unknown>[] }[] = [];
    const want = (k: string) => only === 'all' || only === k;
    if (want('faculty')) sheets.push({ name: 'Faculty', rows: o.faculty.map((f) => ({
      Faculty: f.name, Email: f.email, Batches: f.batches, Students: f.students, Assessments: f.assessments, Submitted: f.submitted, Evaluated: f.evaluated,
      'Results published': f.published, 'Grievances open': f.grievancesOpen, 'Grievances upheld': f.grievancesUpheld, 'Grievances rejected': f.grievancesRejected, 'Flagged to check': f.flagged,
    })) });
    if (want('batches')) sheets.push({ name: 'Batches', rows: o.batches.map((b) => ({
      Batch: b.name, Course: b.course, Faculty: b.faculty, Students: b.students, Teams: b.teams, Assessments: b.assessments, Submitted: b.submitted,
      'Average mark': b.average, Highest: b.highest, Lowest: b.lowest, Grievances: b.grievances, 'Copying flags': b.copyingFlags,
    })) });
    if (want('rankings')) {
      const marked = o.assessments.filter((x) => x.evaluated > 0);
      const all = await Promise.all(marked.map((a) => this.reports.ranking(a.id)));
      marked.forEach((a, i) => sheets.push(this.reports.rankingSheet(`${a.title}`, all[i]!)));
    }
    if (want('grievances')) sheets.push({ name: 'Grievances', rows: o.grievances.map((g) => ({
      Student: g.student, Assessment: g.assessment, Faculty: g.faculty, Criterion: g.criterion, Grievance: g.text, Status: g.state, Ruling: g.ruling ?? '', 'Clarification for AI': g.clarification ?? '',
      'Decided by': g.ruledBy ?? '', Raised: g.raisedAt, 'Days open': g.daysOpen ?? '',
    })) });
    if (want('learning')) sheets.push({ name: 'Learning loop', rows: o.learning.map((l) => ({
      Assessment: l.assessment, 'Rules version': l.version, Criterion: l.criterion, Source: l.source, 'Rule added': l.rule, 'Added by': l.addedBy, Added: l.addedAt, 'Projects on current rules': l.remarked,
    })) });
    await this.reports.audit(u, `EXPORT programme overview (${only})`, 'programme', p.id);
    sendXlsx(res, `projx-${slug(p.name)}-${only === 'all' ? 'overview' : only}-${day()}.xlsx`, this.reports.workbook(sheets));
  }
}
