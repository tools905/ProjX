import { Body, Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { integrityLimits } from './integrity-flags';
import { DEFAULT_VIVA, integritySummary, overallPct, type IntegrityReport, type VivaConfig } from '@projx/shared';
import { AiService } from '../ai/ai.service';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException, forbidden } from '../common/errors';
import { parse } from '../common/zod';
import { env } from '../env';
import { first, iso, WorkService } from '../submissions/work.service';
import { EvaluationService } from './evaluation.service';
import { TruthService, type Truth } from './truth.service';

/**
 * Outcome attainment for one result (4 Dec 2026): each CO's attainment is the share of marks earned on the criteria
 * that assess it; each PO's is the average of its COs' attainment, weighted by the CO→PO weightages (%).
 */
export function attainment(truth: Truth, scores: { criterionId: string; score: number; max: number }[]) {
  const cos = new Map<string, { code: string; statement: string; got: number; max: number; pos: { code: string; title: string; weightPct: number }[] }>();
  for (const c of truth.criteria) {
    const s = scores.find((x) => x.criterionId === c.id);
    if (!s || !c.outcome) continue;
    const row = cos.get(c.outcome.code) ?? { code: c.outcome.code, statement: c.outcome.statement, got: 0, max: 0, pos: c.outcome.pos };
    row.got += s.score; row.max += s.max; cos.set(c.outcome.code, row);
  }
  const pct = (got: number, max: number) => (max ? Math.round((got / max) * 1000) / 10 : 0);
  const coRows = [...cos.values()].map((c) => ({ code: c.code, statement: c.statement, pct: pct(c.got, c.max) }));
  const pos = new Map<string, { code: string; title: string; sum: number; w: number }>();
  for (const c of cos.values()) for (const p of c.pos) {
    const row = pos.get(p.code) ?? { code: p.code, title: p.title, sum: 0, w: 0 };
    row.sum += pct(c.got, c.max) * p.weightPct; row.w += p.weightPct; pos.set(p.code, row);
  }
  const poRows = [...pos.values()].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })).map((p) => ({ code: p.code, title: p.title, pct: Math.round((p.sum / p.w) * 10) / 10 }));
  return { cos: coRows.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })), pos: poRows };
}
import { ReportsService } from './reports.service';
import { sendXlsx } from './oversight.controller';

/**
 * Every grievance on a submission, newest first, across its evaluations. An upheld grievance re-evaluates the
 * project into a new evaluation, so the ruling would otherwise vanish; scoreId is re-pointed to the criterion
 * of the same name in `scores` (the evaluation being shown), or null when it no longer exists.
 */
async function grievanceHistory(db: Db, submissionId: string, scores: { id: string; name: string }[]) {
  const rows = await db.grievance.findMany({ where: { evaluation: { submissionId } }, include: { score: { select: { name: true } } }, orderBy: { createdAt: 'desc' } });
  return rows.map((g) => ({ ...g, scoreId: g.score ? (scores.find((s) => s.name === g.score!.name)?.id ?? null) : null }));
}

/** Faculty: run the AI evaluation, see the ranked batch with reasons, adjust, publish, rule on grievances. */
@Controller('v1')
export class ResultsController {
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(EvaluationService) private evals: EvaluationService,
    @Inject(TruthService) private truth: TruthService, @Inject(EmailService) private email: EmailService, @Inject(AiService) private ai: AiService,
    @Inject(ReportsService) private reports: ReportsService) {}

  /** Faculty: the batch ranking as an Excel sheet (same numbers as the Results page). */
  @Get('assessments/:id/results/export')
  @Can('grade.edit')
  async export(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const a = await this.work.forFaculty(u, id);
    const r = await this.reports.ranking(id);
    await this.reports.audit(u, 'EXPORT results ranking', 'assessment', id);
    const name = a.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    sendXlsx(res, `projx-ranking-${name}.xlsx`, this.reports.workbook([{ ...this.reports.rankingSheet('Ranking', r) }]));
  }

  @Post('assessments/:id/evaluate')
  @Can('grade.edit')
  async evaluate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.work.forFaculty(u, id);
    if (a.status === 'draft') throw new ApiException('CONFLICT', 'Publish the assessment first.', HttpStatus.CONFLICT);
    return this.evals.start(id, u.id);
  }

  /** Display names per submission: team name, or the student's name. */
  private async owners(assessmentId: string) {
    const [subs, teamRows] = await Promise.all([
      this.db.submission.findMany({ where: { assessmentId } }),
      this.db.team.findMany({ where: { assessmentId }, include: { members: { include: { user: true } } } }),
    ]);
    const teams = new Map(teamRows.map((t) => [t.id, t]));
    const users = new Map((await this.db.user.findMany({ where: { id: { in: subs.map((s) => s.userId).filter((x): x is string => !!x) } } })).map((x) => [x.id, x]));
    return new Map(subs.map((s) => {
      const t = s.teamId ? teams.get(s.teamId) : null;
      const one = s.userId ? users.get(s.userId) : null;
      // `people`: who the project belongs to, with roll numbers, for the faculty's project profile (results slider).
      const people = t ? t.members.map((m) => ({ id: m.user.id, name: m.user.name, roll: m.user.rollNo })) : one ? [{ id: one.id, name: one.name, roll: one.rollNo }] : [];
      return [s.id, { name: t?.name ?? one?.name ?? 'Unknown', members: t ? t.members.map((m) => m.user.name) : one ? [one.name] : [], roll: one?.rollNo ?? null, people, team: !!t }];
    }));
  }

  @Get('assessments/:id/results')
  @Can('grade.edit')
  async results(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    // The scope check runs alongside the queries; nothing is returned unless it passes.
    const [a, evals, subs, owners, t, grievances] = await Promise.all([
      this.work.forFaculty(u, id),
      this.db.evaluation.findMany({ where: { assessmentId: id, current: true }, include: { scores: { orderBy: { position: 'asc' } }, grievances: { where: { state: 'open' } } } }),
      this.db.submission.findMany({ where: { assessmentId: id, versions: { some: {} } }, select: { id: true, versions: { select: { number: true }, orderBy: { number: 'desc' }, take: 1 } } }),
      this.owners(id),
      this.db.sourceOfTruth.findFirst({ where: { assessmentId: id }, orderBy: { version: 'desc' } }),
      this.db.grievance.findMany({ where: { evaluation: { assessmentId: id } }, include: { score: true, evaluation: true }, orderBy: { createdAt: 'desc' } }),
    ]);
    const submitted = subs.length;
    const latest = new Map(subs.map((x) => [x.id, x.versions[0]!.number]));
    // Marked on an older version (the student replaced their work) or under older rules (a clarification since).
    const replaced = (e: { version: number; submissionId: string }) => e.version < (latest.get(e.submissionId) ?? e.version);
    const stale = (e: { truthVersion: number }) => !!t && e.truthVersion < t.version;
    // While a project is evaluated again (e.g. after a grievance), keep showing its last finished result, marked "re-evaluating".
    const busy = evals.filter((e) => e.state === 'queued' || e.state === 'running');
    const previous = busy.length ? await this.db.evaluation.findMany({
      where: { submissionId: { in: busy.map((e) => e.submissionId) }, current: false, proposal: false, state: 'done' }, orderBy: { createdAt: 'desc' },
      include: { scores: { orderBy: { position: 'asc' } }, grievances: { where: { state: 'open' } } },
    }) : [];
    const shown = [...evals.filter((e) => e.state === 'done'), ...busy.map((b) => previous.find((p) => p.submissionId === b.submissionId)).filter((p): p is NonNullable<typeof p> => !!p)];
    const reevaluating = new Set(busy.map((b) => b.submissionId));
    const done = shown.sort((x, y) => (y.final ?? 0) - (x.final ?? 0));
    const people = new Map((await this.db.user.findMany({ where: { id: { in: grievances.map((g) => g.raisedBy) } } })).map((x) => [x.id, x.name]));
    return {
      id: a.id, title: a.title, mode: a.mode, course: `${a.course.code} ${a.course.name}`, publishedAt: iso(a.resultsPublishedAt), truthVersion: t?.version ?? null,
      ai: this.ai.offline ? 'offline' : this.ai.provider, threshold: a.similarityThreshold, penalty: a.similarityPenaltyPct,
      // Live queue: projects evaluating now (capped), waiting in line, and when the automatic start happens.
      queue: await (async () => {
        const [runningAll, queuedAll] = await Promise.all([
          this.db.evaluation.count({ where: { current: true, state: 'running' } }),
          this.db.evaluation.count({ where: { current: true, state: 'queued' } }),
        ]);
        return { running: evals.filter((e) => e.state === 'running').length, queued: evals.filter((e) => e.state === 'queued').length, runningAll, queuedAll, cap: env.EVAL_MAX_PARALLEL,
          autoStartAt: !a.autoEvaluatedAt && a.dueAt && a.dueAt > new Date() ? a.dueAt.toISOString() : null };
      })(),
      progress: { submitted, queued: busy.length, done: evals.filter((e) => e.state === 'done').length, failed: evals.filter((e) => e.state === 'failed').length,
        stale: evals.filter((e) => e.state === 'done' && stale(e)).length, replaced: evals.filter((e) => e.state === 'done' && replaced(e)).length,
        redo: evals.filter((e) => e.state === 'done' && (stale(e) || replaced(e))).length },
      criteria: (t ? (t.data as { criteria: { name: string; marks: number }[] }).criteria : []).map((c) => ({ name: c.name, max: c.marks })),
      rows: done.map((e, i) => ({
        evaluationId: e.id, rank: i + 1, ...owners.get(e.submissionId)!, final: e.final, total: e.total, similarityPct: e.similarityPct, penaltyPct: e.penaltyPct, latePenaltyPct: e.latePenaltyPct,
        needsReview: e.needsReview, grievances: e.grievances.length, reevaluating: reevaluating.has(e.submissionId),
        approved: !!e.approvedAt, clean: !reevaluating.has(e.submissionId) && isClean(e, a.similarityThreshold), scores: e.scores.map((s) => ({ id: s.id, name: s.name, score: s.adjusted ?? s.score, max: s.max, red: s.red, adjusted: s.adjusted != null })),
      })),
      failed: evals.filter((e) => e.state === 'failed').map((e) => ({ evaluationId: e.id, name: owners.get(e.submissionId)?.name, error: e.error })),
      grievances: grievances.map((g) => ({ id: g.id, evaluationId: g.evaluationId, who: people.get(g.raisedBy) ?? '—', project: owners.get(g.evaluation.submissionId)?.name, criterion: g.score?.name ?? 'Overall',
        text: g.text, state: g.state, ruling: g.ruling, createdAt: iso(g.createdAt) })),
    };
  }

  private async evaluation(u: AuthUser, id: string) {
    const e = await this.db.evaluation.findUnique({ where: { id }, include: { scores: { orderBy: { position: 'asc' } }, grievances: { orderBy: { createdAt: 'desc' } } } });
    if (!e) throw new ApiException('NOT_FOUND', 'Evaluation not found.', HttpStatus.NOT_FOUND);
    await this.work.forFaculty(u, e.assessmentId);
    return e;
  }

  /** Drill-down: per-criterion score, reasoning, evidence; who did what; similarity matches; grievances. */
  @Get('evaluations/:id')
  @Can('grade.edit')
  async detail(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const e = await this.evaluation(u, id);
    const owners = await this.owners(e.assessmentId);
    const v = await this.db.submissionVersion.findUniqueOrThrow({ where: { submissionId_number: { submissionId: e.submissionId, number: e.version } } });
    const matches = await this.db.similarityMatch.findMany({ where: { assessmentId: e.assessmentId, OR: [{ aId: e.submissionId }, { bId: e.submissionId }] }, orderBy: { pct: 'desc' } });
    const truth = await this.truth.get(e.assessmentId, e.truthVersion);
    const history = await grievanceHistory(this.db, e.submissionId, e.scores);
    // What the student submitted: the files (with a download link), their answers, and the text the AI actually read.
    const read = await this.db.submissionText.findUnique({ where: { submissionId_version: { submissionId: e.submissionId, version: e.version } } });
    const files = await Promise.all((v.files as { label: string; name: string; size: number; path: string }[]).map(async (f) => ({
      label: f.label, name: f.name, size: f.size, url: (await this.work.storage.createSignedUrl(f.path, 3600, { download: f.name })).data?.signedUrl ?? null })));
    const submission = { files, answers: (v.answers as { label: string; kind: string; value: unknown }[]).map((x) => ({ label: x.label, kind: x.kind,
      value: typeof x.value === 'string' ? x.value : (x.value as { fullName?: string; url?: string; commit?: string })?.url ?? JSON.stringify(x.value) })),
      read: ((read?.parts ?? []) as { source: string; text: string }[]).map((p) => ({ source: p.source, chars: p.text.length, text: p.text.slice(0, 6000) })) };
    const asmt = await this.db.assessment.findUniqueOrThrow({ where: { id: e.assessmentId }, select: { similarityThreshold: true, similarityPenaltyPct: true } });
    // A re-evaluation with a comment waiting to be compared (or still running).
    const pr = await this.db.evaluation.findFirst({ where: { submissionId: e.submissionId, proposal: true }, orderBy: { createdAt: 'desc' }, include: { scores: { orderBy: { position: 'asc' } } } });
    const proposal = pr && pr.id !== e.id ? { id: pr.id, state: pr.state, note: pr.note, final: pr.final, total: pr.total, error: pr.error,
      scores: pr.scores.map((s) => ({ name: s.name, score: s.score, max: s.max, reasoning: s.reasoning, evidence: s.evidence })) } : null;
    const people = new Map((await this.db.user.findMany({ where: { id: { in: history.map((g) => g.raisedBy) } } })).map((x) => [x.id, x.name]));
    return {
      id: e.id, submissionId: e.submissionId, integrity: e.integrity ?? null, ...owners.get(e.submissionId)!, state: e.state, final: e.final, total: e.total, summary: e.summary, truthVersion: e.truthVersion,
      needsReview: e.needsReview, version: e.version, flags: e.flags,
      approved: e.approvedAt ? { at: iso(e.approvedAt), by: (await this.db.user.findUnique({ where: { id: e.approvedBy! }, select: { name: true } }))?.name ?? 'Faculty' } : null,
      clean: isClean(e, asmt.similarityThreshold),
      split: await this.split(e),
      late: v.late ? { days: v.lateDays, pct: e.latePenaltyPct } : null, similarityPct: e.similarityPct, penaltyPct: e.penaltyPct, copyingCleared: e.copyingClearedBy ? { reason: e.copyingClearedReason ?? '' } : null, receipt: v.receiptCode, submittedAt: iso(v.submittedAt),
      scores: e.scores.map((s) => ({ id: s.id, name: s.name, max: s.max, score: s.score, scoreA: s.scoreA, scoreB: s.scoreB, red: s.red, reasoning: s.reasoning, evidence: s.evidence,
        adjusted: s.adjusted, adjustReason: s.adjustReason, standard: truth.criteria.find((c) => c.id === s.criterionId)?.guide ?? {},
        weightPct: truth.criteria.find((c) => c.id === s.criterionId)?.weightPct ?? null, outcome: truth.criteria.find((c) => c.id === s.criterionId)?.outcome?.code ?? null })),
      attainment: attainment(truth, e.scores.map((s) => ({ criterionId: s.criterionId, score: s.adjusted ?? s.score, max: s.max }))),
      contributions: e.contributions, submission, proposal, linkChecks: e.linkChecks, copyingRule: { threshold: asmt.similarityThreshold, penaltyPct: asmt.similarityPenaltyPct }, integrityLimits: await integrityLimits(this.db, e.assessmentId),
      similar: matches.map((m) => ({ with: owners.get(m.aId === e.submissionId ? m.bId : m.aId)?.name ?? '—', pct: m.pct, passages: (m.passages as { a: string }[]).map((p) => p.a) })),
      grievances: history.map((g) => ({ id: g.id, scoreId: g.scoreId, who: people.get(g.raisedBy) ?? '—', text: g.text, state: g.state, ruling: g.ruling, clarification: g.clarification, createdAt: iso(g.createdAt) })),
    };
  }

  /**
   * Re-evaluate one project with a faculty comment (5 Dec 2026). The AI marks the whole project again with the comment;
   * the new marks wait as a proposal beside the old ones until faculty keep one.
   */
  @Post('evaluations/:id/reevaluate')
  @Can('grade.edit')
  async reevaluate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { note } = parse(z.object({ note: z.string().trim().min(5, 'Say what the AI should look at again.').max(1500) }), body);
    const e = await this.evaluation(u, id);
    if (await this.db.evaluation.count({ where: { submissionId: e.submissionId, proposal: true, state: { in: ['queued', 'running'] } } })) throw new ApiException('CONFLICT', 'This project is already being re-evaluated.', HttpStatus.CONFLICT);
    await this.db.evaluation.updateMany({ where: { submissionId: e.submissionId, proposal: true }, data: { proposal: false } }); // an older unanswered proposal is set aside
    const t = (await this.truth.latest(e.assessmentId))!;
    const p = await this.db.evaluation.create({ data: { assessmentId: e.assessmentId, submissionId: e.submissionId, version: e.version, truthVersion: t.version, current: false, proposal: true, note,
      latePenaltyPct: e.latePenaltyPct, penaltyPct: e.penaltyPct, similarityPct: e.similarityPct, copyingClearedBy: e.copyingClearedBy, copyingClearedReason: e.copyingClearedReason } });
    await this.evals.queue(p.id, u.id);
    return this.detail(u, id);
  }

  /** Keep the re-evaluation's new marks (they become the current result) or the old ones. `:id` is the proposal. */
  @Post('evaluations/:id/keep')
  @Can('grade.edit')
  async keep(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { use } = parse(z.object({ use: z.enum(['new', 'old']) }), body);
    const p = await this.evaluation(u, id);
    if (!p.proposal) throw new ApiException('CONFLICT', 'This re-evaluation was already decided.', HttpStatus.CONFLICT);
    if (p.state !== 'done') throw new ApiException('CONFLICT', 'Wait for the re-evaluation to finish.', HttpStatus.CONFLICT);
    const cur = await this.db.evaluation.findFirst({ where: { submissionId: p.submissionId, current: true } });
    if (use === 'new') {
      await this.db.$transaction([
        this.db.evaluation.updateMany({ where: { submissionId: p.submissionId, current: true }, data: { current: false } }),
        this.db.evaluation.update({ where: { id: p.id }, data: { current: true, proposal: false } }),
      ]);
      return this.detail(u, p.id);
    }
    await this.db.evaluation.update({ where: { id: p.id }, data: { proposal: false } });
    return this.detail(u, cur?.id ?? p.id);
  }

  /** Faculty clear (or put back) the automatic copying penalty on one project, with a reason. Audited by the interceptor. */
  @Post('evaluations/:id/copying')
  @Can('grade.edit')
  async copying(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { clear, reason } = parse(z.object({ clear: z.boolean(), reason: z.string().trim().max(500).default('') })
      .refine((x) => !x.clear || x.reason.length >= 5, { message: 'Say why you are clearing the copying penalty.', path: ['reason'] }), body);
    const e = await this.evaluation(u, id);
    const a = await this.db.assessment.findUniqueOrThrow({ where: { id: e.assessmentId }, select: { similarityThreshold: true, similarityPenaltyPct: true } });
    const over = (e.similarityPct ?? 0) >= a.similarityThreshold;
    await this.db.evaluation.update({ where: { id }, data: clear
      ? { copyingClearedBy: u.id, copyingClearedReason: reason, penaltyPct: 0 }
      : { copyingClearedBy: null, copyingClearedReason: null, penaltyPct: over ? a.similarityPenaltyPct : 0 } });
    await this.evals.recompute(id);
    await this.reports.audit(u, clear ? `CLEAR copying penalty: ${reason}` : 'RESTORE copying penalty', 'evaluation', id);
    return this.detail(u, id);
  }

  /** Faculty adjust one criterion with a reason (audited by the interceptor, reason kept on the score). */
  @Post('evaluations/:id/scores/:scoreId')
  @Can('grade.edit')
  async adjust(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('scoreId', ParseUUIDPipe) scoreId: string, @Body() body: unknown) {
    const { score, reason } = parse(z.object({ score: z.number().min(0).nullable(), reason: z.string().trim().min(5, 'Say why you are changing this score.').max(500) }), body);
    const e = await this.evaluation(u, id);
    const s = e.scores.find((x) => x.id === scoreId);
    if (!s) throw new ApiException('NOT_FOUND', 'Score not found.', HttpStatus.NOT_FOUND);
    if (score != null && score > s.max) throw new ApiException('VALIDATION', `The most for “${s.name}” is ${s.max}.`, HttpStatus.BAD_REQUEST);
    await this.db.criterionScore.update({ where: { id: scoreId }, data: { adjusted: score, adjustReason: reason, adjustedBy: u.id } });
    await this.evals.recompute(id);
    // Changed marks need approving again.
    if (e.approvedAt) await this.db.evaluation.update({ where: { id }, data: { approvedAt: null, approvedBy: null } });
    // Every faculty mark change teaches the AI (5 Dec 2026): it becomes a rule on this criterion in a new version of the
    // standard. Projects already marked are re-marked only when faculty ask ("Re-evaluate N with clarifications").
    if (score != null && score !== s.score) {
      const dir = score > s.score ? 'higher' : 'lower';
      await this.truth.clarify(e.assessmentId, { criterionId: s.criterionId, text: `Faculty marked “${s.name}” ${dir} than the AI on one project (${s.score} → ${score} out of ${s.max}). Their reason: ${reason} Apply the same judgement to similar work.`,
        fromOverride: { evaluationId: id, scoreId, from: s.score, to: score, max: s.max } }, u.id);
    }
    return this.detail(u, id);
  }

  /**
   * Faculty review deck (F-EVAL-13): confirm a criterion's mark as it stands, or flag it for a second look ("Check").
   * A changed mark is saved through `adjust` first; this records the decision. Every decision is audited.
   */
  @Post('evaluations/:id/scores/:scoreId/review')
  @Can('grade.edit')
  async review(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('scoreId', ParseUUIDPipe) scoreId: string, @Body() body: unknown) {
    const { decision } = parse(z.object({ decision: z.enum(['confirmed', 'flagged']) }), body);
    const e = await this.evaluation(u, id);
    const s = e.scores.find((x) => x.id === scoreId);
    if (!s) throw new ApiException('NOT_FOUND', 'Score not found.', HttpStatus.NOT_FOUND);
    const mark = s.adjusted ?? s.score;
    if (decision === 'flagged' && !e.needsReview) await this.db.evaluation.update({ where: { id }, data: { needsReview: true } });
    await this.db.auditLog.create({ data: { actorId: u.id, activeRole: u.activeRole, action: decision === 'confirmed' ? 'REVIEW confirmed' : 'REVIEW flagged', entityType: 'criterion_score', entityId: scoreId, statusCode: '200',
      after: { evaluationId: id, criterion: s.name, mark, max: s.max, ai: s.score, changed: s.adjusted != null && s.adjusted !== s.score } } });
    return this.reviewLog(u, id);
  }

  /** The review decisions on one project's criteria, newest first, with who made them. */
  @Get('evaluations/:id/review-log')
  @Can('grade.edit')
  async reviewLog(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const e = await this.evaluation(u, id);
    const rows = await this.db.auditLog.findMany({ where: { entityType: 'criterion_score', entityId: { in: e.scores.map((s) => s.id) }, action: { startsWith: 'REVIEW ' } }, orderBy: { at: 'desc' }, take: 100 });
    const ids = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))];
    const users = ids.length ? await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    return { items: rows.map((r) => ({ id: String(r.id), at: r.at, scoreId: r.entityId, decision: r.action === 'REVIEW confirmed' ? 'confirmed' as const : 'flagged' as const,
      by: users.find((x) => x.id === r.actorId)?.name ?? 'Faculty', ...(r.after as { criterion: string; mark: number; max: number; ai: number; changed: boolean }) })) };
  }

  /**
   * Bulk approve (Phase 1): approve every clean project in one go, so faculty spend their time on the Check cases.
   * Each approval is its own audit row. Re-running is a no-op for projects already approved.
   */
  @Post('assessments/:id/results/approve-clean')
  @Can('grade.edit')
  async approveClean(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    parse(z.object({}).strict(), body ?? {});
    const a = await this.work.forFaculty(u, id);
    const evals = await this.db.evaluation.findMany({ where: { assessmentId: id, current: true, state: 'done', approvedAt: null }, include: { scores: true, grievances: true } });
    const clean = evals.filter((e) => isClean(e, a.similarityThreshold));
    const at = new Date();
    for (const e of clean) {
      await this.db.evaluation.update({ where: { id: e.id }, data: { approvedAt: at, approvedBy: u.id } });
      await this.db.auditLog.create({ data: { actorId: u.id, activeRole: u.activeRole, action: 'RESULTS approve (bulk, clean)', entityType: 'evaluation', entityId: e.id, statusCode: '200', after: { final: e.final, total: e.total } } });
    }
    return { approved: clean.length, skipped: evals.length - clean.length };
  }

  /** Approve (or un-approve) one project's marks. Audited. */
  @Post('evaluations/:id/approve')
  @Can('grade.edit')
  async approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { approve } = parse(z.object({ approve: z.boolean() }).strict(), body);
    const e = await this.evaluation(u, id);
    if (e.state !== 'done') throw new ApiException('CONFLICT', 'Wait for the evaluation to finish.', HttpStatus.CONFLICT);
    await this.db.evaluation.update({ where: { id }, data: approve ? { approvedAt: new Date(), approvedBy: u.id } : { approvedAt: null, approvedBy: null } });
    await this.db.auditLog.create({ data: { actorId: u.id, activeRole: u.activeRole, action: approve ? 'RESULTS approve' : 'RESULTS unapprove', entityType: 'evaluation', entityId: id, statusCode: '200', after: { final: e.final, total: e.total } } });
    return this.detail(u, id);
  }

  /** Team split: each member's own part, commits, viva mark and project % (the shared % plus any change faculty made). */
  private async split(e: { id: string; assessmentId: string; submissionId: string; final: number | null; contributions: unknown; memberAdjust: unknown; scores: { max: number }[] }) {
    const sub = await this.db.submission.findUniqueOrThrow({ where: { id: e.submissionId } });
    if (!sub.teamId) return null;
    const team = await this.db.team.findUniqueOrThrow({ where: { id: sub.teamId }, include: { members: { include: { user: { select: { id: true, name: true, rollNo: true } } } } } });
    const a = await this.db.assessment.findUniqueOrThrow({ where: { id: e.assessmentId }, select: { viva: true } });
    const cfg = { ...DEFAULT_VIVA, ...((a.viva ?? {}) as Partial<VivaConfig>) };
    const max = e.scores.reduce((n, x) => n + x.max, 0);
    const projectPct = e.final != null && max ? Math.round(((100 * e.final) / max) * 10) / 10 : null;
    const contrib = (e.contributions ?? []) as { userId?: string; name: string; parts?: string[]; commits?: number }[];
    const totalCommits = contrib.reduce((n, c) => n + (c.commits ?? 0), 0);
    const vivas = cfg.enabled ? await this.db.vivaSession.findMany({ where: { assessmentId: e.assessmentId, submissionId: e.submissionId, practice: false, status: { not: 'superseded' } }, orderBy: { version: 'desc' } }) : [];
    const adj = (e.memberAdjust ?? {}) as MemberAdjust;
    return {
      projectPct, vivaOn: cfg.enabled, vivaWeightPct: cfg.weightPct ?? 20,
      members: team.members.map((m) => {
        const c = contrib.find((x) => x.userId === m.user.id) ?? contrib.find((x) => x.name === m.user.name);
        const v = vivas.find((x) => x.userId === m.user.id);
        const viva = v && v.scoring === 'done' ? (v.adjusted ?? v.score) : null;
        const delta = memberDelta(adj, m.user.id);
        const mine = memberProjectPct(projectPct, delta);
        return { userId: m.user.id, name: m.user.name, roll: m.user.rollNo, parts: c?.parts ?? [], commitsPct: totalCommits && c?.commits != null ? Math.round((c.commits / totalCommits) * 100) : null,
          viva, delta, reason: adj[m.user.id]?.reason ?? null, projectPct: mine, overallPct: overallPct(mine, cfg.enabled ? viva : null, cfg.weightPct ?? 20) };
      }),
    };
  }

  /** Team split: change one member's share of the project mark (percentage points, with a reason). 0 clears it. Audited. */
  @Post('evaluations/:id/members/:userId')
  @Can('grade.edit')
  async memberSplit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() body: unknown) {
    const { delta, reason } = parse(z.object({ delta: z.number().min(-50).max(50), reason: z.string().trim().max(500) }).strict(), body);
    const e = await this.evaluation(u, id);
    const sub = await this.db.submission.findUniqueOrThrow({ where: { id: e.submissionId } });
    if (!sub.teamId || !(await this.db.teamMember.findFirst({ where: { teamId: sub.teamId, userId } }))) throw new ApiException('NOT_FOUND', 'That student is not in this team.', HttpStatus.NOT_FOUND);
    if (delta !== 0 && reason.length < 5) throw new ApiException('VALIDATION', 'Say why this member’s mark differs (the student sees this).', HttpStatus.BAD_REQUEST);
    const adj = { ...((e.memberAdjust ?? {}) as MemberAdjust) };
    const before = adj[userId] ?? null;
    if (delta === 0) delete adj[userId]; else adj[userId] = { delta, reason, by: u.id, at: new Date().toISOString() };
    await this.db.evaluation.update({ where: { id }, data: { memberAdjust: adj, approvedAt: null, approvedBy: null } });
    await this.db.auditLog.create({ data: { actorId: u.id, activeRole: u.activeRole, action: 'GRADE team split', entityType: 'evaluation', entityId: id, statusCode: '200', after: { userId, before, after: adj[userId] ?? null } } });
    return this.detail(u, id);
  }

  /** Release every evaluated result to students (decision 2 Dec 2026: faculty publish the batch; afterwards they review grieved and red cases). */
  @Post('assessments/:id/results/publish')
  @Can('grade.publish')
  async publish(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.work.forFaculty(u, id);
    const evals = await this.db.evaluation.findMany({ where: { assessmentId: id, current: true, state: 'done' } });
    if (!evals.length) throw new ApiException('CONFLICT', 'Run the AI evaluation first.', HttpStatus.CONFLICT);
    if (await this.db.evaluation.count({ where: { assessmentId: id, current: true, state: { in: ['queued', 'running'] } } })) throw new ApiException('CONFLICT', 'Wait for the evaluation to finish.', HttpStatus.CONFLICT);
    const before = a.resultsPublishedAt;
    await this.db.assessment.update({ where: { id }, data: { resultsPublishedAt: new Date() } });
    // Email only students released by this publish: everyone the first time, then those marked since the last publish.
    const firstMarked = before ? new Map((await this.db.evaluation.groupBy({ by: ['submissionId'], where: { assessmentId: id }, _min: { createdAt: true } })).map((g) => [g.submissionId, g._min.createdAt!])) : null;
    for (const e of evals) {
      if (firstMarked && firstMarked.get(e.submissionId)! <= before!) continue;
      const s = await this.db.submission.findUniqueOrThrow({ where: { id: e.submissionId } });
      for (const p of await this.work.people(s)) await this.email.send(p.email, 'results.published', `Your result: ${a.title}`, [
        `Hello ${first(p.name)},`, `Your result for ${a.title} is ready, with the reasons for each mark.`, 'If a reason looks wrong, you can raise a grievance from the result page.',
      ], { label: 'See my result', url: `${env.WEB_ORIGIN}/student/grades/${id}` });
    }
    const staff = a.course.staff.map((x) => x.userId);
    await this.email.notify(staff, 'results.published', `Results published: ${a.title}`, `${evals.length} result${evals.length > 1 ? 's' : ''} released to students. Grievances will appear here.`, `/faculty/assessments/${id}/results`);
    return { published: evals.length };
  }

  /**
   * Faculty rule on a grievance. Upheld: the ruling becomes a clarification in the source of truth (new version)
   * and that project is evaluated again against it. This is the self-learning loop; no model is trained on student data.
   */
  @Post('grievances/:gid/rule')
  @Can('appeal.answer')
  async rule(@CurrentUser() u: AuthUser, @Param('gid', ParseUUIDPipe) gid: string, @Body() body: unknown) {
    const v = parse(z.object({ uphold: z.boolean(), ruling: z.string().trim().min(5, 'Write a short ruling for the student.').max(1000), clarification: z.string().trim().max(1000).optional() }), body);
    const g = await this.db.grievance.findUnique({ where: { id: gid }, include: { evaluation: true, score: true } });
    if (!g) throw new ApiException('NOT_FOUND', 'Grievance not found.', HttpStatus.NOT_FOUND);
    const a = await this.work.forFaculty(u, g.evaluation.assessmentId);
    if (g.state !== 'open') throw new ApiException('CONFLICT', 'This grievance is already decided.', HttpStatus.CONFLICT);
    if (v.uphold && !v.clarification) throw new ApiException('VALIDATION', 'Write the clarification the AI should follow from now on.', HttpStatus.BAD_REQUEST);
    await this.db.grievance.update({ where: { id: gid }, data: { state: v.uphold ? 'upheld' : 'rejected', ruling: v.ruling, clarification: v.clarification ?? null, ruledBy: u.id, ruledAt: new Date() } });
    let reevaluated = false;
    if (v.uphold) {
      const criterionId = g.score?.criterionId ?? null;
      await this.truth.clarify(a.id, { criterionId, text: v.clarification!, fromGrievanceId: gid }, u.id);
      await this.evals.start(a.id, u.id, [g.evaluation.submissionId], { grievanceId: gid });
      reevaluated = true;
    }
    const s = await this.db.submission.findUniqueOrThrow({ where: { id: g.evaluation.submissionId } });
    for (const p of await this.work.people(s)) await this.email.send(p.email, 'grievance.ruled', `Grievance ${v.uphold ? 'upheld' : 'answered'}: ${a.title}`, [
      `Hello ${first(p.name)},`, `Your faculty ${v.uphold ? 'upheld' : 'did not uphold'} the grievance about “${g.score?.name ?? 'your result'}”.`, `Ruling: ${v.ruling}`,
      ...(reevaluated ? ['Your project is being evaluated again with this clarification. Your result will update shortly.'] : []),
    ], { label: 'See my result', url: `${env.WEB_ORIGIN}/student/grades/${a.id}` });
    return { ok: true, reevaluated };
  }
}

/** Students: published results with reasons, and grievances (journey: Grades). Nothing before faculty publish (BR-02). */
@Controller('v1/student/grades')
export class StudentGradesController {
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(EmailService) private email: EmailService) {}

  private async mine(u: AuthUser, assessmentId: string) {
    const { a } = await this.work.forStudent(u, assessmentId);
    const team = a.mode === 'team' ? await this.work.teamOf(a.id, u.id) : null;
    const sub = await this.db.submission.findUnique({ where: { assessmentId_ownerKey: { assessmentId, ownerKey: team?.id ?? u.id } }, include: { versions: { orderBy: { number: 'desc' }, take: 1, select: { submittedAt: true } } } });
    const submittedAt = sub?.versions[0]?.submittedAt.toISOString() ?? null;
    if (!a.resultsPublishedAt) return { a, e: null, submitted: !!submittedAt, submittedAt };
    let e = sub && await this.db.evaluation.findFirst({ where: { submissionId: sub.id, current: true }, include: { scores: { orderBy: { position: 'asc' } }, grievances: { orderBy: { createdAt: 'desc' } } } });
    // A project first marked after the last publish stays hidden until faculty publish again (no scores before faculty publish).
    if (e) {
      const firstEval = await this.db.evaluation.findFirst({ where: { submissionId: sub!.id }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
      if (firstEval!.createdAt > a.resultsPublishedAt) e = null;
    }
    return { a, e, submitted: !!submittedAt, submittedAt };
  }

  @Get()
  @Can('grade.viewOwn')
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.db.assessment.findMany({
      where: { status: { in: ['published', 'closed'] }, sections: { some: { section: { enrolments: { some: { userId: u.id, status: 'active' } } } } } },
      include: { course: true }, orderBy: { dueAt: 'desc' },
    });
    const out = [];
    for (const a of rows) {
      const { e, submittedAt } = await this.mine(u, a.id);
      out.push({ id: a.id, title: a.title, kind: a.kind, course: `${a.course.code} ${a.course.name}`, published: !!a.resultsPublishedAt, submittedAt,
        final: e?.state === 'done' ? e.final : null, max: e?.scores.reduce((n, s) => n + s.max, 0) ?? null, updating: !!e && e.state !== 'done' });
    }
    return { items: out };
  }

  @Get(':id')
  @Can('grade.viewOwn')
  async one(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { a, e, submitted } = await this.mine(u, id);
    if (!a.resultsPublishedAt) return { id, title: a.title, published: false };
    // Submitted after this batch's results went out: not marked yet (marking starts at the deadline), so say that rather than "no result".
    if (!e) return { id, title: a.title, published: true, result: null, pending: submitted ? { startsAt: null } : null };
    const truth = (await this.db.sourceOfTruth.findUnique({ where: { assessmentId_version: { assessmentId: id, version: e.truthVersion } } }))?.data as unknown as Truth | undefined;
    const crit = (cid: string) => truth?.criteria.find((c) => c.id === cid);
    return {
      id, title: a.title, published: true, course: `${a.course.code} ${a.course.name}`,
      result: e.state !== 'done' ? { updating: true } : {
        updating: false, final: e.final, total: e.total, max: e.scores.reduce((n, s) => n + s.max, 0), latePenaltyPct: e.latePenaltyPct, penaltyPct: e.penaltyPct, summary: e.summary, linkChecks: e.linkChecks,
        scores: e.scores.map((s) => ({ id: s.id, name: s.name, max: s.max, score: s.adjusted ?? s.score, reasoning: s.reasoning, evidence: s.evidence, adjustReason: s.adjusted != null ? s.adjustReason : null,
          weightPct: crit(s.criterionId)?.weightPct ?? null, outcome: crit(s.criterionId)?.outcome ? { code: crit(s.criterionId)!.outcome!.code, statement: crit(s.criterionId)!.outcome!.statement } : null })),
        attainment: truth ? attainment(truth, e.scores.map((s) => ({ criterionId: s.criterionId, score: s.adjusted ?? s.score, max: s.max }))) : null,
        viva: await this.vivaResult(id, u.id, a.viva, e.final, e.scores.reduce((n, s) => n + s.max, 0), memberDelta(e.memberAdjust, u.id)),
        // Team split: this member's change to the shared project mark, with the faculty's reason.
        member: memberDelta(e.memberAdjust, u.id) ? { delta: memberDelta(e.memberAdjust, u.id), reason: (e.memberAdjust as MemberAdjust)[u.id]!.reason,
          projectPct: memberProjectPct(e.final != null ? (100 * e.final) / Math.max(1, e.scores.reduce((n, s) => n + s.max, 0)) : null, memberDelta(e.memberAdjust, u.id)) } : null,
        // Every integrity check, 0% included, once results are published (9 Dec 2026).
        integrity: integritySummary((e.integrity ?? null) as unknown as IntegrityReport | null, e.similarityPct, a.similarityThreshold, (await integrityLimits(this.db, id)).citationFlagMin),
      },
      grievances: (await grievanceHistory(this.db, e.submissionId, e.scores)).map((g) => ({ id: g.id, scoreId: g.scoreId, text: g.text, state: g.state, ruling: g.ruling, mine: g.raisedBy === u.id })),
    };
  }

  /** The student's viva mark and overall mark (project % mixed with the viva by its weight), when the viva is on. */
  private async vivaResult(assessmentId: string, userId: string, viva: unknown, final: number | null, max: number, delta = 0) {
    const cfg = { ...DEFAULT_VIVA, ...((viva ?? {}) as Partial<VivaConfig>) };
    if (!cfg.enabled) return null;
    const v = await this.db.vivaSession.findFirst({ where: { assessmentId, userId, practice: false, status: { not: 'superseded' } }, orderBy: { version: 'desc' } });
    const score = v && v.scoring === 'done' ? (v.adjusted ?? v.score) : null;
    const projectPct = memberProjectPct(final != null && max ? (100 * final) / max : null, delta);
    return { status: v?.status ?? null, score, weightPct: cfg.weightPct ?? 20, reasoning: v?.scoring === 'done' ? (v.adjusted != null ? v.adjustReason : v.reasoning) : null,
      evidence: v?.scoring === 'done' && v.adjusted == null ? v.evidence : [], projectPct: projectPct == null ? null : Math.round(projectPct * 10) / 10, overallPct: overallPct(projectPct, score, cfg.weightPct ?? 20) };
  }

  @Post(':id/grievances')
  @Can('appeal.raise')
  async raise(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const v = parse(z.object({ scoreId: z.string().uuid().nullable(), text: z.string().trim().min(10, 'Explain what looks wrong, in a sentence or two.').max(1500) }), body);
    const { a, e } = await this.mine(u, id);
    if (!a.resultsPublishedAt || !e || e.state !== 'done') throw forbidden('Results are not available yet.');
    if (v.scoreId && !e.scores.some((s) => s.id === v.scoreId)) throw new ApiException('VALIDATION', 'Pick a criterion from your result.', HttpStatus.BAD_REQUEST);
    if (e.grievances.some((g) => g.state === 'open' && g.scoreId === v.scoreId)) throw new ApiException('CONFLICT', 'There is already an open grievance about this.', HttpStatus.CONFLICT);
    await this.db.grievance.create({ data: { evaluationId: e.id, scoreId: v.scoreId, raisedBy: u.id, text: v.text } });
    for (const f of this.work.staffEmails(a)) await this.email.send(f.email, 'grievance.raised', `Grievance: ${a.title}`, [`Hello ${first(f.name)},`, `${u.name} raised a grievance about ${v.scoreId ? `“${e.scores.find((s) => s.id === v.scoreId)!.name}”` : 'their result'}.`, `“${v.text}”`],
      { label: 'Review it', url: `${env.WEB_ORIGIN}/faculty/assessments/${a.id}/results` });
    return this.one(u, id);
  }
}


/** Team split (Phase 1): a member's change to the shared project mark, in percentage points. */
export type MemberAdjust = Record<string, { delta: number; reason: string; by: string; at: string }>;
export const memberDelta = (adj: unknown, userId: string) => Number((adj as MemberAdjust | null)?.[userId]?.delta ?? 0);
/** The member's project %: the shared project % plus their own change, kept within 0-100. */
export const memberProjectPct = (projectPct: number | null, delta: number) => (projectPct == null ? null : Math.round(Math.max(0, Math.min(100, projectPct + delta)) * 10) / 10);

/**
 * "Clean" (bulk approve, Phase 1): finished, nothing for faculty to look at: not in Check, no criterion where the two
 * models disagree, no open grievance, no unreviewed copying over the limit, no flags, and the integrity checks have
 * finished (code, web, references and viva authorship raise flags when over the limits: F-EVAL-16).
 */
export function isClean(e: { state: string; needsReview: boolean; flags: unknown; integrity?: unknown; similarityPct: number | null; copyingClearedBy: string | null; scores: { red: boolean }[]; grievances: { state: string }[] }, threshold: number) {
  return e.state === 'done' && e.integrity != null && !e.needsReview && !(e.flags as unknown[] ?? []).length && !e.scores.some((x) => x.red)
    && !e.grievances.some((g) => g.state === 'open') && !((e.similarityPct ?? 0) >= threshold && !e.copyingClearedBy);
}
