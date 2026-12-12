import { Body, Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { calibrationStats, istDay, overallPct, type VivaTurn } from '@projx/shared';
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
    const [s, prac] = await Promise.all([this.viva.mine(id, u.id, pq === '1'),
      this.db.vivaSession.findFirst({ where: { assessmentId: id, userId: u.id, practice: true }, select: { status: true } })]);
    const turns = (s?.transcript ?? []) as unknown as VivaTurn[];
    return {
      practice: pq === '1', practiceStatus: prac?.status ?? null, title: a.title,
      // F-VIVA-05: submitted, and the viva is waiting for the AI evaluation to finish (the page polls until it opens).
      waiting: s?.status === 'scheduled' && !s.practice ? 'evaluation' as const : null,
      enabled: true, lengthMin: cfg.lengthMin, questions: cfg.questions, requireCamera: cfg.requireCamera, weightPct: cfg.weightPct, windowHours: cfg.windowHours ?? 24,
      mode: env.GEMINI_API_KEY && env.VIVA_LIVE !== 'off' ? 'live' : 'browser',
      session: s && { status: s.status, opensAt: s.opensAt, closesAt: s.closesAt, consented: !!s.consentAt, startedAt: s.startedAt, endedAt: s.endedAt,
        answered: turns.filter((t) => t.role === 'student').length,
        // F-VIVA-08: the student's own words, for the one-time fix after the viva (no marks).
        editUntil: !s.practice && !s.transcriptEditedAt && s.editUntil && s.editUntil.getTime() > Date.now() ? s.editUntil : null,
        edited: !!s.transcriptEditedAt,
        transcript: !s.practice && s.status === 'done' ? turns.map((t) => ({ role: t.role, text: t.text })) : [],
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
    const live = await this.viva.liveToken(qs, cfg);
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

  /**
   * F-VIVA-08: fix speech-to-text mistakes in the student's own answers, once, before `editUntil`. Only student turns
   * change (same count, same order); the examiner's questions stay. The original is kept for faculty and the edit is audited.
   */
  @Post('transcript')
  @Can('submission.create')
  async editTranscript(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { answers } = parse(z.object({ answers: z.array(z.string().trim().max(4000)).max(MAX_TURNS) }), body);
    await this.work.forStudent(u, id);
    const s = await this.viva.mine(id, u.id, false);
    if (!s || s.status !== 'done') throw new ApiException('CONFLICT', 'You can fix the transcript only after your viva ends.', HttpStatus.CONFLICT);
    if (s.transcriptEditedAt) throw new ApiException('CONFLICT', 'You have already fixed your transcript. It can be changed only once.', HttpStatus.CONFLICT);
    if (!s.editUntil || s.editUntil.getTime() < Date.now()) throw new ApiException('CONFLICT', 'The time to fix your transcript is over.', HttpStatus.CONFLICT);
    const turns = s.transcript as unknown as VivaTurn[];
    const mine = turns.filter((t) => t.role === 'student');
    if (answers.length !== mine.length) throw new ApiException('VALIDATION', 'Send one answer for each of your answers in the transcript.', HttpStatus.BAD_REQUEST);
    let k = 0;
    const next = turns.map((t) => (t.role === 'student' ? { ...t, text: answers[k++] || '(no answer)' } : t));
    const done = await this.db.vivaSession.updateMany({ where: { id: s.id, transcriptEditedAt: null }, data: { transcript: next as unknown as Prisma.InputJsonValue, originalTranscript: turns as unknown as Prisma.InputJsonValue, transcriptEditedAt: new Date() } });
    if (!done.count) throw new ApiException('CONFLICT', 'You have already fixed your transcript. It can be changed only once.', HttpStatus.CONFLICT);
    await this.db.auditLog.create({ data: { actorId: u.id, activeRole: u.activeRole, action: 'VIVA transcript edited', entityType: 'viva_session', entityId: s.id, statusCode: '200', after: { changed: answers.filter((x, i) => x !== mine[i]!.text).length } } });
    return { ok: true };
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
      reasoning: r.reasoning, evidence: r.evidence, questions: r.questions, transcript: r.transcript, editedAt: r.transcriptEditedAt, originalTranscript: r.originalTranscript,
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

/** F-VIVA-07 (11 Dec 2026): Viva setup is open only from this many hours before a student's viva opens until it closes. */
/**
 * 12 Dec 2026: viva setup opens only once the student clicks "Head to viva" after submitting (an audit row), and stays
 * open until that project's viva has ended (done, missed or closed).
 */
async function setupWindow(db: Db, userId: string) {
  const live = await db.vivaSession.findMany({ where: { userId, practice: false, status: { in: ['scheduled', 'open', 'in_progress'] }, closesAt: { gt: new Date() } }, select: { id: true } });
  if (!live.length) return { current: null };
  const headed = await db.auditLog.findFirst({ where: { actorId: userId, action: 'VIVA head to viva', entityType: 'viva_session', entityId: { in: live.map((x) => x.id) } }, select: { id: true } });
  return { current: headed ? live[0] : null };
}

/**
 * F-VIVA-06 (9 Dec 2026): Viva setup's dummy viva. Once per student per day (India time), kept on the server so a new
 * browser or a cleared cache doesn't reset it. Only when it was taken is stored: no audio, transcript or mark.
 */
@Controller('v1/student/viva-setup')
export class StudentVivaSetupController {
  constructor(@Inject(DB) private db: Db, @Inject(VivaService) private viva: VivaService) {}

  @Get()
  @Can('submission.create')
  async status(@CurrentUser() u: AuthUser) {
    const { day, nextAt } = istDay();
    const [today, last] = await Promise.all([
      this.db.vivaRehearsal.findUnique({ where: { userId_day: { userId: u.id, day } } }),
      this.db.vivaRehearsal.findFirst({ where: { userId: u.id, completedAt: { not: null } }, orderBy: { completedAt: 'desc' } }),
    ]);
    // Real vivas open now, for "Hop on to your actual viva" once the dummy is done.
    const open = await this.db.vivaSession.findMany({ where: { userId: u.id, practice: false, status: { in: ['open', 'in_progress'] }, closesAt: { gt: new Date() } }, orderBy: { closesAt: 'asc' }, select: { assessmentId: true, status: true, closesAt: true } });
    const titles = await this.db.assessment.findMany({ where: { id: { in: open.map((o) => o.assessmentId) } }, select: { id: true, title: true } });
    const win = await setupWindow(this.db, u.id);
    return {
      allowed: !!win.current, nextOpensAt: null,
      doneToday: !!today?.completedAt, startedToday: !!today, nextAt: nextAt.toISOString(), lastDoneAt: last?.completedAt ?? null,
      openVivas: open.map((o) => ({ assessmentId: o.assessmentId, title: titles.find((t) => t.id === o.assessmentId)?.title ?? 'Assessment', status: o.status, closesAt: o.closesAt })),
    };
  }

  /** Claims today's dummy viva. Starting again the same day (a reload mid-way) is fine until it has been completed. */
  @Post('start')
  @Can('submission.create')
  async start(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    parse(z.object({}).strict(), body ?? {});
    if (!(await setupWindow(this.db, u.id)).current) throw new ApiException('FORBIDDEN', 'Viva setup opens when you head to your viva after submitting, and stays open until that viva ends.', HttpStatus.FORBIDDEN);
    const { day, nextAt } = istDay();
    const r = await this.db.vivaRehearsal.upsert({ where: { userId_day: { userId: u.id, day } }, create: { userId: u.id, day }, update: {} });
    if (r.completedAt) throw new ApiException('CONFLICT', `You’ve done today’s dummy viva. You can take another from ${nextAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`, HttpStatus.CONFLICT);
    return { ok: true };
  }

  /** "Head to viva" after submitting: unlocks viva setup until this project's viva ends. Logged; repeat clicks are no-ops. */
  @Post('head')
  @Can('submission.create')
  async head(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const { assessmentId } = parse(z.object({ assessmentId: z.string().uuid() }).strict(), body);
    const s = await this.db.vivaSession.findFirst({ where: { userId: u.id, assessmentId, practice: false, status: { in: ['scheduled', 'open', 'in_progress'] } }, orderBy: { opensAt: 'desc' }, select: { id: true } });
    if (!s) throw new ApiException('NOT_FOUND', 'No viva is waiting for this assessment.', HttpStatus.NOT_FOUND);
    const done = await this.db.auditLog.findFirst({ where: { actorId: u.id, action: 'VIVA head to viva', entityType: 'viva_session', entityId: s.id }, select: { id: true } });
    if (!done) await this.db.auditLog.create({ data: { actorId: u.id, activeRole: u.activeRole, action: 'VIVA head to viva', entityType: 'viva_session', entityId: s.id, statusCode: '200', after: { assessmentId } } });
    return { ok: true };
  }

  @Post('complete')
  @Can('submission.create')
  async complete(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    parse(z.object({}).strict(), body ?? {});
    const { day } = istDay();
    const r = await this.db.vivaRehearsal.findUnique({ where: { userId_day: { userId: u.id, day } } });
    if (!r) throw new ApiException('CONFLICT', 'Start the dummy viva first.', HttpStatus.CONFLICT);
    if (!r.completedAt) await this.db.vivaRehearsal.update({ where: { id: r.id }, data: { completedAt: new Date() } });
    return this.status(u);
  }
}
