import { Controller, Get, Inject, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { courseFilterSchema } from '@projx/shared';
import type { Response } from 'express';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';
import { WorkService } from '../submissions/work.service';
import { day, sendXlsx } from './oversight.controller';
import { ReportsService } from './reports.service';

const r1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const PASS = 0.4; // 40% of the marks

/**
 * Faculty insights: Overview (what needs doing), per-assessment charts (student performance + AI evaluation),
 * and Reports with an Excel download. Only the faculty member's own courses in the active term. Read-only.
 */
@Controller('v1/faculty')
export class InsightsController {
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(ReportsService) private reports: ReportsService,
    @Inject(ScopeService) private scope: ScopeService) {}

  /** `?courseId=` narrows a view to one of the caller's courses (F-RPT-06). Anything else is refused. */
  private async courseFilter(u: AuthUser, q: unknown) {
    const { courseId } = parse(courseFilterSchema, q ?? {});
    if (courseId) await this.scope.facultyCourse(u, courseId);
    return courseId;
  }

  /** Numbers for every assessment in the faculty member's live courses, or one of them (one round of queries). */
  private async batches(u: AuthUser, courseId?: string) {
    const as = await this.db.assessment.findMany({
      where: { course: { staff: { some: { userId: u.id } }, term: { status: 'active' }, archivedAt: null }, ...(courseId ? { courseId } : {}) },
      include: { course: { select: { code: true, name: true } }, sections: { include: { section: { include: { _count: { select: { enrolments: { where: { status: 'active' } } } } } } } } },
      orderBy: { dueAt: 'asc' },
    });
    const ids = as.map((a) => a.id);
    const [subs, evals, griev, firstEval] = await Promise.all([
      this.db.submission.findMany({ where: { assessmentId: { in: ids }, versions: { some: {} } }, select: { id: true, assessmentId: true, versions: { orderBy: { number: 'desc' }, take: 1, select: { late: true } } } }),
      this.db.evaluation.findMany({ where: { assessmentId: { in: ids }, current: true }, select: { id: true, assessmentId: true, submissionId: true, state: true, final: true, needsReview: true, similarityPct: true, copyingClearedBy: true, scores: { select: { max: true, red: true } } } }),
      this.db.grievance.findMany({ where: { evaluation: { assessmentId: { in: ids } } }, select: { state: true, evaluation: { select: { assessmentId: true } } } }),
      this.db.evaluation.groupBy({ by: ['submissionId'], where: { assessmentId: { in: ids } }, _min: { createdAt: true } }),
    ]);
    const first = new Map(firstEval.map((g) => [g.submissionId, g._min.createdAt!]));
    return as.map((a) => {
      const sub = subs.filter((s) => s.assessmentId === a.id);
      const ev = evals.filter((e) => e.assessmentId === a.id);
      const done = ev.filter((e) => e.state === 'done' && e.final != null);
      const max = done[0]?.scores.reduce((n, s) => n + s.max, 0) ?? null;
      const finals = done.map((e) => e.final!);
      const g = griev.filter((x) => x.evaluation.assessmentId === a.id);
      const unreleased = a.resultsPublishedAt ? done.filter((e) => (first.get(e.submissionId) ?? new Date(0)) > a.resultsPublishedAt!).length : done.length;
      const students = a.sections.reduce((n, s) => n + s.section._count.enrolments, 0);
      return {
        id: a.id, courseId: a.courseId, title: a.title, status: a.status, mode: a.mode, course: `${a.course.code} ${a.course.name}`, dueAt: a.dueAt?.toISOString() ?? null,
        resultsPublishedAt: a.resultsPublishedAt?.toISOString() ?? null, students, submitted: sub.length, late: sub.filter((s) => s.versions[0]?.late).length,
        marking: ev.filter((e) => e.state === 'queued' || e.state === 'running').length, marked: done.length, failed: ev.filter((e) => e.state === 'failed').length,
        check: done.filter((e) => e.needsReview).length, copying: done.filter((e) => (e.similarityPct ?? 0) >= a.similarityThreshold && !e.copyingClearedBy).length,
        grievancesOpen: g.filter((x) => x.state === 'open').length, grievances: g.length, unreleased,
        scores: done.reduce((n, e) => n + e.scores.length, 0), disagree: done.reduce((n, e) => n + e.scores.filter((s) => s.red).length, 0),
        max, avg: avg(finals) == null ? null : r1(avg(finals)!), median: median(finals), pass: max && finals.length ? Math.round((finals.filter((f) => f >= max * PASS).length / finals.length) * 100) : null,
      };
    });
  }

  @Get('overview')
  @Can('grade.edit')
  async overview(@CurrentUser() u: AuthUser, @Query() q: unknown) {
    const b = await this.batches(u, await this.courseFilter(u, q));
    const live = b.filter((x) => x.status !== 'draft');
    const now = Date.now();
    const actions: { kind: string; text: string; href: string; tone: 'g' | 'a' | 'r' | 'b' }[] = [];
    for (const x of live) {
      if (x.grievancesOpen) actions.push({ kind: 'grievance', tone: 'r', text: `${x.grievancesOpen} grievance${x.grievancesOpen > 1 ? 's' : ''} to answer · ${x.title}`, href: `/faculty/assessments/${x.id}/results` });
      if (x.unreleased) actions.push({ kind: 'publish', tone: 'g', text: `${x.unreleased} result${x.unreleased > 1 ? 's' : ''} ready to publish · ${x.title}`, href: `/faculty/assessments/${x.id}/results` });
      if (x.check) actions.push({ kind: 'check', tone: 'a', text: `${x.check} project${x.check > 1 ? 's' : ''} marked “Check” · ${x.title}`, href: `/faculty/assessments/${x.id}/results` });
      if (x.failed) actions.push({ kind: 'failed', tone: 'r', text: `${x.failed} evaluation${x.failed > 1 ? 's' : ''} failed · ${x.title}`, href: `/faculty/assessments/${x.id}/results` });
      const dueIn = x.dueAt ? new Date(x.dueAt).getTime() - now : null;
      if (dueIn != null && dueIn > 0 && dueIn < 3 * 864e5 && x.submitted < x.students && x.mode !== 'team') actions.push({ kind: 'nudge', tone: 'b', text: `${x.students - x.submitted} students haven’t submitted · ${x.title} is due soon`, href: `/faculty/assessments/${x.id}/students` });
    }
    return {
      totals: {
        open: live.filter((x) => !x.dueAt || new Date(x.dueAt).getTime() > now).length, submitted: live.reduce((n, x) => n + x.submitted, 0), marked: live.reduce((n, x) => n + x.marked, 0),
        toPublish: live.reduce((n, x) => n + x.unreleased, 0), check: live.reduce((n, x) => n + x.check, 0), grievances: live.reduce((n, x) => n + x.grievancesOpen, 0),
        marking: live.reduce((n, x) => n + x.marking, 0), failed: live.reduce((n, x) => n + x.failed, 0), copying: live.reduce((n, x) => n + x.copying, 0),
        // How often the two models agreed (within 1 mark) across every criterion mark: BR-24.
        agree: (() => { const s = live.reduce((n, x) => n + x.scores, 0); return s ? Math.round(((s - live.reduce((n, x) => n + x.disagree, 0)) / s) * 100) : null; })(),
      },
      actions, upcoming: live.filter((x) => x.dueAt && new Date(x.dueAt).getTime() > now).slice(0, 5), batches: b,
    };
  }

  /** Charts for one assessment: how students did, and how the AI marked. */
  @Get('assessments/:id/insights')
  @Can('grade.edit')
  async insights(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.work.forFaculty(u, id);
    const [rank, evals, griev, subs, students] = await Promise.all([
      this.reports.ranking(id),
      this.db.evaluation.findMany({ where: { assessmentId: id, current: true }, include: { scores: { orderBy: { position: 'asc' } } } }),
      this.db.grievance.findMany({ where: { evaluation: { assessmentId: id } }, select: { state: true } }),
      this.db.submission.findMany({ where: { assessmentId: id, versions: { some: {} } }, select: { versions: { orderBy: { number: 'desc' }, take: 1, select: { late: true, submittedAt: true } } } }),
      this.work.roster(a).then((r) => r.length),
    ]);
    const done = evals.filter((e) => e.state === 'done' && e.final != null);
    const max = rank.rows[0]?.max ?? rank.criteria.reduce((n, c) => n + c.max, 0);
    // Marks in ten bands of 10%, with who is in each band (for click-to-filter).
    const bands = Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}–${i * 10 + 10}%`, from: i * 10, names: [] as string[] }));
    for (const r of rank.rows) if (r.final != null && max) bands[Math.min(9, Math.floor((r.final / max) * 10))]!.names.push(r.name);
    const all = done.flatMap((e) => e.scores);
    const criteria = rank.criteria.map((c) => {
      const s = all.filter((x) => x.name === c.name);
      const fin = s.map((x) => x.adjusted ?? x.score);
      return {
        name: c.name, max: c.max, avg: avg(fin) == null ? null : r1(avg(fin)!), pct: avg(fin) == null || !c.max ? null : Math.round((avg(fin)! / c.max) * 100),
        modelA: avg(s.map((x) => x.scoreA)) == null ? null : r1(avg(s.map((x) => x.scoreA))!), modelB: avg(s.map((x) => x.scoreB)) == null ? null : r1(avg(s.map((x) => x.scoreB))!),
        disagree: s.filter((x) => x.red).length, adjusted: s.filter((x) => x.adjusted != null).length,
      };
    });
    const secs = done.filter((e) => e.finishedAt).map((e) => (e.finishedAt!.getTime() - e.createdAt.getTime()) / 1000).filter((x) => x > 0 && x < 3600);
    const finals = rank.rows.map((r) => r.final).filter((x): x is number => x != null);
    return {
      id, title: a.title, course: `${a.course.code} ${a.course.name}`, status: a.status, dueAt: a.dueAt?.toISOString() ?? null, resultsPublishedAt: a.resultsPublishedAt?.toISOString() ?? null, max,
      performance: {
        students, submitted: subs.length, late: subs.filter((s) => s.versions[0]?.late).length, marked: done.length,
        avg: avg(finals) == null ? null : r1(avg(finals)!), median: median(finals), best: finals.length ? Math.max(...finals) : null, lowest: finals.length ? Math.min(...finals) : null,
        pass: max && finals.length ? Math.round((finals.filter((f) => f >= max * PASS).length / finals.length) * 100) : null,
        bands, criteria, top: rank.rows.slice(0, 5).map((r) => ({ name: r.name, final: r.final })), bottom: rank.rows.slice(-5).reverse().map((r) => ({ name: r.name, final: r.final })),
      },
      ai: {
        queued: evals.filter((e) => e.state === 'queued').length, running: evals.filter((e) => e.state === 'running').length, done: done.length, failed: evals.filter((e) => e.state === 'failed').length,
        scores: all.length, agree: all.length ? Math.round((all.filter((x) => !x.red).length / all.length) * 100) : null,
        avgGap: all.length ? r1(avg(all.map((x) => Math.abs(x.scoreA - x.scoreB)))!) : null,
        check: done.filter((e) => e.needsReview).length, adjusted: all.filter((x) => x.adjusted != null).length, copying: done.filter((e) => (e.similarityPct ?? 0) >= a.similarityThreshold && !e.copyingClearedBy).length,
        avgSeconds: secs.length ? Math.round(avg(secs)!) : null,
        grievances: { raised: griev.length, open: griev.filter((g) => g.state === 'open').length, upheld: griev.filter((g) => g.state === 'upheld').length, rejected: griev.filter((g) => g.state === 'rejected').length },
      },
    };
  }

  /** Reports: batch performance, every student across assessments, and the grievance log. */
  @Get('reports')
  @Can('grade.edit')
  async reportsView(@CurrentUser() u: AuthUser, @Query() q: unknown) {
    const b = (await this.batches(u, await this.courseFilter(u, q))).filter((x) => x.status !== 'draft');
    const rankings = await Promise.all(b.map(async (x) => ({ id: x.id, title: x.title, r: await this.reports.ranking(x.id) })));
    const people = new Map<string, { name: string; ids: string; marks: Record<string, number | null> }>();
    for (const { title, r } of rankings) for (const row of r.rows) {
      for (const [i, name] of row.members.split(', ').filter(Boolean).entries()) {
        const id = row.ids.split(', ')[i] ?? name;
        const p = people.get(id) ?? { name, ids: id, marks: {} };
        p.marks[title] = row.max ? Math.round(((row.final ?? 0) / row.max) * 100) : null;
        people.set(id, p);
      }
    }
    const grievances = await this.db.grievance.findMany({
      where: { evaluation: { assessmentId: { in: b.map((x) => x.id) } } }, orderBy: { createdAt: 'desc' }, take: 200,
      include: { score: { select: { name: true } }, evaluation: { select: { assessment: { select: { title: true } } } } },
    });
    const raisers = new Map((await this.db.user.findMany({ where: { id: { in: grievances.map((g) => g.raisedBy) } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    return {
      batches: b, assessments: b.map((x) => x.title),
      students: [...people.values()].sort((x, y) => x.name.localeCompare(y.name)),
      grievances: grievances.map((g) => ({ id: g.id, assessment: g.evaluation.assessment.title, who: raisers.get(g.raisedBy) ?? '—', criterion: g.score?.name ?? 'Overall', text: g.text, state: g.state, ruling: g.ruling, at: g.createdAt.toISOString() })),
    };
  }

  @Get('reports/export')
  @Can('grade.edit')
  async export(@CurrentUser() u: AuthUser, @Query() q: unknown, @Res() res: Response) {
    const courseId = await this.courseFilter(u, q);
    const r = await this.reportsView(u, { courseId });
    const b = (await this.batches(u, courseId)).filter((x) => x.status !== 'draft');
    const rankings = await Promise.all(b.map(async (x) => this.reports.rankingSheet(x.title, await this.reports.ranking(x.id))));
    const buf = this.reports.workbook([
      { name: 'Batch performance', rows: r.batches.map((x) => ({ Assessment: x.title, Course: x.course, Due: x.dueAt, Students: x.students, Submitted: x.submitted, Late: x.late, Marked: x.marked,
        'Average': x.avg, 'Median': x.median, 'Out of': x.max, 'Pass % (≥40%)': x.pass, 'Marked Check': x.check, 'Copying flagged': x.copying, 'Grievances': x.grievances, 'Results published': x.resultsPublishedAt })) },
      { name: 'Students', rows: r.students.map((s) => ({ Student: s.name, 'University ID': s.ids, ...Object.fromEntries(r.assessments.map((t) => [`${t} (%)`, s.marks[t] ?? null])) })) },
      { name: 'Grievances', rows: r.grievances.map((g) => ({ Assessment: g.assessment, 'Raised by': g.who, Criterion: g.criterion, Grievance: g.text, State: g.state, Ruling: g.ruling, Raised: g.at })) },
      ...rankings,
    ]);
    await this.reports.audit(u, 'report.faculty.export', 'faculty', u.id);
    sendXlsx(res, `projx-faculty-reports-${day()}.xlsx`, buf);
  }
}
