import { Body, Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { calibrationStats, overallPct, type VivaTurn } from '@projx/shared';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { parse } from '../common/zod';
import { env } from '../env';
import { WorkService } from '../submissions/work.service';
import { vivaOf, VivaService, type VivaQuestion } from './viva.service';

const turnsSchema = z.object({ turns: z.array(z.object({ role: z.enum(['ai', 'student']), text: z.string().trim().min(1).max(4000) })).min(1).max(60) });
const MAX_TURNS = 200;
const MAX_SNAPSHOTS = 4;
const nowIso = () => new Date().toISOString();

/** The student's AI viva: status, consent, start (live voice or browser voice), answers, snapshots, finish. */
@Controller('v1/student/assessments/:id/viva')
export class StudentVivaController {
  constructor(@Inject(DB) private db: Db, @Inject(VivaService) private viva: VivaService, @Inject(WorkService) private work: WorkService) {}

  @Get()
  @Can('submission.create')
  async get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('practice') pq?: string) {
    const { a } = await this.work.forStudent(u, id);
    const cfg = vivaOf(a);
    if (!cfg.enabled) return { enabled: false };
    const s = await this.viva.mine(id, u.id, pq === '1');
    const turns = (s?.transcript ?? []) as unknown as VivaTurn[];
    const prac = await this.db.vivaSession.findFirst({ where: { assessmentId: id, userId: u.id, practice: true }, select: { status: true } });
    return {
      practice: pq === '1', practiceStatus: prac?.status ?? null,
      enabled: true, lengthMin: cfg.lengthMin, questions: cfg.questions, requireCamera: cfg.requireCamera, weightPct: cfg.weightPct,
      mode: env.GEMINI_API_KEY ? 'live' : 'browser',
      session: s && { status: s.status, opensAt: s.opensAt, closesAt: s.closesAt, consented: !!s.consentAt, startedAt: s.startedAt, endedAt: s.endedAt,
        answered: turns.filter((t) => t.role === 'student').length,
        // Marks only after faculty publish (non-negotiable 2).
        score: !s.practice && a.resultsPublishedAt && s.scoring === 'done' ? (s.adjusted ?? s.score) : null },
    };
  }

  @Post('consent')
  @Can('submission.create')
  async consent(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('practice') pq?: string) {
    await this.work.forStudent(u, id);
    const s = await this.viva.mine(id, u.id, pq === '1');
    this.viva.guard(s, ['open', 'in_progress']);
    await this.db.vivaSession.update({ where: { id: s!.id }, data: { consentAt: s!.consentAt ?? new Date() } });
    return { ok: true };
  }

  /** Starts (or rejoins) the viva. Live mode returns a short-lived token; browser mode returns the next question. */
  @Post('start')
  @Can('submission.create')
  async start(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('practice') pq?: string) {
    const { a } = await this.work.forStudent(u, id);
    const cfg = vivaOf(a);
    const s = await this.viva.mine(id, u.id, pq === '1');
    this.viva.guard(s, ['open', 'in_progress']);
    if (!s!.consentAt) throw new ApiException('CONFLICT', 'Please agree to the viva terms first.', HttpStatus.CONFLICT);
    await this.viva.writeQuestions(s!.id); // usually written already by the viva.questions job
    const up = await this.db.vivaSession.update({ where: { id: s!.id }, data: { status: 'in_progress', startedAt: s!.startedAt ?? new Date() } });
    const qs = up.questions as unknown as VivaQuestion[];
    const live = await this.viva.liveToken(qs, cfg.lengthMin);
    if (live) return { mode: 'live' as const, ...live, lengthMin: cfg.lengthMin, total: qs.length, startedAt: up.startedAt };
    return { mode: 'browser' as const, lengthMin: cfg.lengthMin, total: qs.length, startedAt: up.startedAt, ...this.next(qs, up.transcript as unknown as VivaTurn[]) };
  }

  /** Browser voice mode: saves the answer to the current question and returns the next one. */
  @Post('answer')
  @Can('submission.create')
  async answer(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('practice') pq: string | undefined, @Body() body: unknown) {
    const { index, text } = parse(z.object({ index: z.number().int().min(0).max(20), text: z.string().trim().max(4000) }), body);
    await this.work.forStudent(u, id);
    const s = await this.viva.mine(id, u.id, pq === '1');
    this.viva.guard(s, ['in_progress']);
    const qs = s!.questions as unknown as VivaQuestion[];
    const turns = s!.transcript as unknown as VivaTurn[];
    const cur = this.next(qs, turns);
    if (cur.done || cur.index !== index) return cur; // already answered (a double click or a retry): no duplicate turn
    const add: VivaTurn[] = [{ role: 'ai', text: qs[index]!.text, at: nowIso() }, { role: 'student', text: text || '(no answer)', at: nowIso() }];
    const up = await this.db.vivaSession.update({ where: { id: s!.id }, data: { transcript: [...turns, ...add] as unknown as Prisma.InputJsonValue } });
    const nxt = this.next(qs, up.transcript as unknown as VivaTurn[]);
    if (nxt.done) await this.viva.finish(s!.id);
    return nxt;
  }

  /** Live mode: the browser sends the transcribed turns as they happen. */
  @Post('turns')
  @Can('submission.create')
  async turns(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('practice') pq: string | undefined, @Body() body: unknown) {
    const { turns } = parse(turnsSchema, body);
    await this.work.forStudent(u, id);
    const s = await this.viva.mine(id, u.id, pq === '1');
    this.viva.guard(s, ['in_progress']);
    const cur = s!.transcript as unknown as VivaTurn[];
    const next = [...cur, ...turns.map((t) => ({ ...t, at: nowIso() }))].slice(0, MAX_TURNS);
    await this.db.vivaSession.update({ where: { id: s!.id }, data: { transcript: next as unknown as Prisma.InputJsonValue } });
    return { saved: next.length };
  }

  /** A camera snapshot (JPEG, small). No video is recorded. */
  @Post('snapshot')
  @Can('submission.create')
  async snapshot(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('practice') pq: string | undefined, @Body() body: unknown) {
    const { image } = parse(z.object({ image: z.string().regex(/^data:image\/jpeg;base64,/).max(400_000) }), body);
    await this.work.forStudent(u, id);
    const s = await this.viva.mine(id, u.id, pq === '1');
    this.viva.guard(s, ['in_progress']);
    const list = s!.snapshots as unknown as string[];
    if (s!.practice || list.length >= MAX_SNAPSHOTS) return { saved: list.length }; // a practice viva keeps no photos
    const path = `viva/${s!.assessmentId}/${s!.id}/${list.length + 1}.jpg`;
    const { error } = await this.work.storage.upload(path, Buffer.from(image.split(',')[1]!, 'base64'), { contentType: 'image/jpeg', upsert: true });
    if (error) throw new ApiException('INTERNAL', 'The snapshot could not be saved.', HttpStatus.BAD_GATEWAY);
    await this.db.vivaSession.update({ where: { id: s!.id }, data: { snapshots: [...list, path] } });
    return { saved: list.length + 1 };
  }

  @Post('finish')
  @Can('submission.create')
  async finish(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('practice') pq?: string) {
    await this.work.forStudent(u, id);
    const s = await this.viva.mine(id, u.id, pq === '1');
    if (s?.status === 'done') return { ok: true };
    this.viva.guard(s, ['in_progress']);
    await this.viva.finish(s!.id);
    return { ok: true };
  }

  private next(qs: VivaQuestion[], turns: VivaTurn[]) {
    const index = turns.filter((t) => t.role === 'student').length;
    return index >= qs.length ? { done: true as const, index, question: null } : { done: false as const, index, question: qs[index]!.text };
  }
}

/** Faculty: every student's viva on an assessment, and changing a viva mark with a reason (audited). */
@Controller('v1/assessments/:id/vivas')
export class FacultyVivaController {
  constructor(@Inject(DB) private db: Db, @Inject(VivaService) private viva: VivaService, @Inject(WorkService) private work: WorkService) {}

  @Get()
  @Can('grade.edit')
  async list(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.work.forFaculty(u, id);
    const cfg = vivaOf(a);
    if (!cfg.enabled) return { enabled: false, items: [] };
    await this.viva.ensure(id);
    const rows = await this.db.vivaSession.findMany({ where: { assessmentId: id, practice: false, status: { not: 'superseded' } }, orderBy: [{ version: 'desc' }] });
    const users = await this.db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, name: true, rollNo: true } });
    const latest = new Map<string, (typeof rows)[number]>();
    for (const r of rows) if (!latest.has(`${r.submissionId}:${r.userId}`)) latest.set(`${r.submissionId}:${r.userId}`, r);
    const items = await Promise.all([...latest.values()].map(async (r) => ({
      id: r.id, submissionId: r.submissionId, userId: r.userId, name: users.find((x) => x.id === r.userId)?.name ?? 'Student', rollNo: users.find((x) => x.id === r.userId)?.rollNo ?? null,
      status: r.status, opensAt: r.opensAt, closesAt: r.closesAt, startedAt: r.startedAt, endedAt: r.endedAt, scoring: r.scoring,
      scoreA: r.scoreA, scoreB: r.scoreB, score: r.score, adjusted: r.adjusted, adjustReason: r.adjustReason, final: r.adjusted ?? r.score, red: r.red, authorship: r.authorship,
      reasoning: r.reasoning, evidence: r.evidence, questions: r.questions, transcript: r.transcript,
      snapshots: await Promise.all((r.snapshots as unknown as string[]).map(async (p) => (await this.work.storage.createSignedUrl(p, 600)).data?.signedUrl ?? null)),
    })));
    return { enabled: true, weightPct: cfg.weightPct, items };
  }

  /**
   * Calibration: faculty mark 3-5 finished vivas blind (the AI's mark stays hidden until they have marked that one),
   * then see how close the AI is to them.
   */
  @Get('calibration')
  @Can('grade.edit')
  async calibration(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.work.forFaculty(u, id);
    const rows = await this.db.vivaSession.findMany({ where: { assessmentId: id, practice: false, status: 'done', scoring: 'done' }, orderBy: { endedAt: 'asc' }, take: 30 });
    const users = await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, name: true } });
    const items = rows.map((r) => {
      const marked = r.calibScore != null;
      return { id: r.id, name: users.find((x) => x.id === r.userId)?.name ?? 'Student', questions: r.questions, transcript: r.transcript, calibScore: r.calibScore,
        ai: marked ? (r.adjusted ?? r.score) : null, reasoning: marked ? r.reasoning : null };
    });
    const pairs = rows.filter((r) => r.calibScore != null && (r.adjusted ?? r.score) != null).map((r) => ({ ai: (r.adjusted ?? r.score)!, faculty: r.calibScore! }));
    return { items, stats: calibrationStats(pairs) };
  }

  @Post(':sessionId/calibrate')
  @Can('grade.edit')
  async calibrate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sessionId', ParseUUIDPipe) sessionId: string, @Body() body: unknown) {
    const { score } = parse(z.object({ score: z.number().min(0).max(10) }), body);
    await this.work.forFaculty(u, id);
    const s = await this.db.vivaSession.findFirst({ where: { id: sessionId, assessmentId: id, practice: false, status: 'done' } });
    if (!s) throw new ApiException('NOT_FOUND', 'Viva not found.', HttpStatus.NOT_FOUND);
    await this.db.vivaSession.update({ where: { id: s.id }, data: { calibScore: score, calibBy: u.id } });
    return { ok: true };
  }

  @Post(':sessionId/adjust')
  @Can('grade.edit')
  async adjust(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('sessionId', ParseUUIDPipe) sessionId: string, @Body() body: unknown) {
    const { score, reason } = parse(z.object({ score: z.number().min(0).max(10).nullable(), reason: z.string().trim().min(5, 'Say why you are changing this viva mark.').max(500) }), body);
    await this.work.forFaculty(u, id);
    const s = await this.db.vivaSession.findFirst({ where: { id: sessionId, assessmentId: id, practice: false } });
    if (!s) throw new ApiException('NOT_FOUND', 'Viva not found.', HttpStatus.NOT_FOUND);
    await this.db.vivaSession.update({ where: { id: s.id }, data: { adjusted: score, adjustReason: reason, adjustedBy: u.id, ...(s.scoring !== 'done' && score != null ? { scoring: 'done' } : {}) } });
    return { ok: true };
  }
}

export { overallPct };
