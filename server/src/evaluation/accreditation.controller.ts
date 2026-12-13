import { Controller, Get, Inject, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { memberDelta, memberProjectPct } from './results.controller';
import { DEFAULT_VIVA, lmsCsv, nbaLevel, overallPct, type VivaConfig } from '@projx/shared';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { WorkService } from '../submissions/work.service';
import { sendXlsx } from './oversight.controller';
import { ReportsService } from './reports.service';
import { attainment } from './results.controller';
import type { Truth } from './truth.service';

const TARGET_PCT = 60; // a student "attains" a CO at 60% of its marks (common NBA target; shown in the sheet)
const PASS_PCT = 40;   // pass mark (BR: at least 40% of the marks)
const r1 = (n: number) => Math.round(n * 10) / 10;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export interface StudentRow { email: string; rollNo: string | null; name: string; projectPct: number | null; viva: number | null; overall: number | null; cos: Record<string, number> }

/**
 * Accreditation reports (Phase 1, 6 Dec 2026): NBA CO/PO attainment, NAAC 2.6.2/2.6.3, and an LMS grade import CSV.
 * Built from the current finished evaluations (faculty changes included) and each student's viva. Read-only and audited.
 */
@Controller('v1/assessments/:id/reports')
export class AccreditationController {
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(ReportsService) private reports: ReportsService) {}

  /** One row per student who submitted (team members share the project mark; the viva is their own). */
  async students(assessmentId: string, viva: VivaConfig): Promise<{ rows: StudentRow[]; truth: Truth | null }> {
    const evals = await this.db.evaluation.findMany({ where: { assessmentId, current: true, state: 'done' }, include: { scores: true } });
    const subs = await this.db.submission.findMany({ where: { id: { in: evals.map((e) => e.submissionId) } } });
    const members = await this.db.teamMember.findMany({ where: { teamId: { in: subs.map((s) => s.teamId).filter((x): x is string => !!x) } } });
    const vivas = viva.enabled ? await this.db.vivaSession.findMany({ where: { assessmentId, practice: false, status: { in: ['done', 'missed'] }, scoring: 'done' } }) : [];
    const truths = new Map<number, Truth>();
    const rows: StudentRow[] = [];
    let latest: Truth | null = null;
    for (const e of evals) {
      if (!truths.has(e.truthVersion)) truths.set(e.truthVersion, (await this.db.sourceOfTruth.findUnique({ where: { assessmentId_version: { assessmentId, version: e.truthVersion } } }))?.data as unknown as Truth);
      const truth = truths.get(e.truthVersion)!;
      latest ??= truth;
      const max = e.scores.reduce((n, s) => n + s.max, 0);
      const projectPct = e.final != null && max ? (100 * e.final) / max : null;
      const at = truth ? attainment(truth, e.scores.map((s) => ({ criterionId: s.criterionId, score: s.adjusted ?? s.score, max: s.max }))) : { cos: [], pos: [] };
      const s = subs.find((x) => x.id === e.submissionId);
      const ids = s?.teamId ? members.filter((m) => m.teamId === s.teamId).map((m) => m.userId) : s?.userId ? [s.userId] : [];
      const users = await this.db.user.findMany({ where: { id: { in: ids } } });
      for (const u of users) {
        const v = vivas.filter((x) => x.userId === u.id).sort((a, b) => b.version - a.version)[0];
        const vs = v ? (v.adjusted ?? v.score) : null;
        const mine = memberProjectPct(projectPct, memberDelta(e.memberAdjust, u.id)); // team split
        rows.push({ email: u.email, rollNo: u.rollNo, name: u.name, projectPct: mine, viva: vs, overall: overallPct(mine, viva.enabled ? vs : null, viva.weightPct ?? 20), cos: Object.fromEntries(at.cos.map((c) => [c.code, c.pct])) });
      }
    }
    return { rows: rows.sort((a, b) => a.name.localeCompare(b.name)), truth: latest };
  }

  /** CO rows (who reached the target, the NBA level) and PO rows (CO levels weighted by the CO-PO map). */
  coPo(rows: StudentRow[], truth: Truth | null) {
    const cos = new Map<string, { code: string; statement: string; pos: { code: string; title: string; weightPct: number }[] }>();
    for (const c of truth?.criteria ?? []) if (c.outcome) cos.set(c.outcome.code, { code: c.outcome.code, statement: c.outcome.statement, pos: c.outcome.pos });
    const coRows = [...cos.values()].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })).map((c) => {
      const assessed = rows.filter((r) => r.cos[c.code] != null);
      const atTarget = assessed.filter((r) => r.cos[c.code]! >= TARGET_PCT).length;
      const share = assessed.length ? (100 * atTarget) / assessed.length : 0;
      const avg = assessed.length ? assessed.reduce((n, r) => n + r.cos[c.code]!, 0) / assessed.length : 0;
      return { code: c.code, statement: c.statement, assessed: assessed.length, atTarget, share: r1(share), avg: r1(avg), level: nbaLevel(share), pos: c.pos };
    });
    const pos = new Map<string, { code: string; title: string; sum: number; w: number }>();
    for (const c of coRows) for (const p of c.pos) { const x = pos.get(p.code) ?? { code: p.code, title: p.title, sum: 0, w: 0 }; x.sum += c.level * p.weightPct; x.w += p.weightPct; pos.set(p.code, x); }
    const poRows = [...pos.values()].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })).map((p) => ({ code: p.code, title: p.title, level: p.w ? Math.round((p.sum / p.w) * 100) / 100 : 0 }));
    return { coRows, poRows };
  }

  @Get('nba')
  @Can('grade.edit')
  async nba(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const a = await this.work.forFaculty(u, id);
    const { rows, truth } = await this.students(id, { ...DEFAULT_VIVA, ...((a.viva ?? {}) as Partial<VivaConfig>) });
    const { coRows, poRows } = this.coPo(rows, truth);
    await this.reports.audit(u, 'EXPORT NBA attainment', 'assessment', id);
    sendXlsx(res, `projx-nba-${slug(a.title)}.xlsx`, this.reports.workbook([
      { name: 'About', rows: [{ Assessment: a.title, Course: `${a.course.code} ${a.course.name}`, 'Target (a student attains a CO at)': `${TARGET_PCT}% of its marks`, 'Levels': '3: ≥70% of students at target · 2: ≥60% · 1: ≥50% · 0: below', Generated: new Date().toISOString() }] },
      { name: 'CO attainment', rows: coRows.map((c) => ({ CO: c.code, Statement: c.statement, 'Students assessed': c.assessed, [`Students ≥ ${TARGET_PCT}%`]: c.atTarget, '% of students at target': c.share, 'Average %': c.avg, 'Attainment level (0-3)': c.level })) },
      { name: 'PO attainment', rows: poRows.map((p) => ({ PO: p.code, Title: p.title, 'Attainment level (0-3)': p.level })) },
      { name: 'Students', rows: rows.map((r) => ({ Name: r.name, 'University ID': r.rollNo, Email: r.email, ...Object.fromEntries(coRows.map((c) => [`${c.code} %`, r.cos[c.code] ?? null])), 'Project %': r.projectPct, 'Viva /10': r.viva, 'Overall %': r.overall })) },
    ]));
  }

  @Get('naac')
  @Can('grade.edit')
  async naac(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const a = await this.work.forFaculty(u, id);
    const { rows, truth } = await this.students(id, { ...DEFAULT_VIVA, ...((a.viva ?? {}) as Partial<VivaConfig>) });
    const { coRows } = this.coPo(rows, truth);
    const marked = rows.filter((r) => r.overall != null);
    const passed = marked.filter((r) => r.overall! >= PASS_PCT).length;
    await this.reports.audit(u, 'EXPORT NAAC report', 'assessment', id);
    sendXlsx(res, `projx-naac-${slug(a.title)}.xlsx`, this.reports.workbook([
      { name: '2.6.3 Pass percentage', rows: [{ Assessment: a.title, Course: `${a.course.code} ${a.course.name}`, 'Students appeared': marked.length, [`Students passed (≥ ${PASS_PCT}%)`]: passed, 'Pass percentage': marked.length ? r1((100 * passed) / marked.length) : null }] },
      { name: '2.6.2 CO attainment', rows: coRows.map((c) => ({ CO: c.code, Statement: c.statement, 'Average %': c.avg, '% of students at target': c.share, 'Attainment level (0-3)': c.level })) },
      { name: 'Students', rows: rows.map((r) => ({ Name: r.name, 'University ID': r.rollNo, 'Overall %': r.overall, Result: r.overall == null ? '' : r.overall >= PASS_PCT ? 'Pass' : 'Fail' })) },
    ]));
  }

  /** LMS grade import (Moodle/Canvas style CSV). `scale` = what the grade column is out of (default 100). */
  @Get('lms')
  @Can('grade.edit')
  async lms(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('scale') scale: string | undefined, @Res() res: Response) {
    const a = await this.work.forFaculty(u, id);
    const out = Math.max(1, Math.min(1000, Number(scale) || 100));
    const { rows } = await this.students(id, { ...DEFAULT_VIVA, ...((a.viva ?? {}) as Partial<VivaConfig>) });
    await this.reports.audit(u, 'EXPORT LMS grades', 'assessment', id);
    const csv = lmsCsv(a.title, rows.map((r) => ({ email: r.email, idNumber: r.rollNo, name: r.name, grade: r.overall == null ? null : r1((r.overall * out) / 100) })));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="projx-lms-${slug(a.title)}.csv"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send('﻿' + csv);
  }
}
