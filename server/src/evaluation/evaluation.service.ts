import { HttpStatus, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import { AiService, type ModelSlot, type Schema } from '../ai/ai.service';
import { fileText, gitContribution, repoText } from '../ai/extract';
import { DB, type Db } from '../common/db';
import { env } from '../env';
import { ApiException } from '../common/errors';
import { EmailService } from '../common/email.service';
import { QueueService } from '../queue/queue.service';
import { WorkService } from '../submissions/work.service';
import { TruthService, type Truth, type TruthCriterion } from './truth.service';

interface VFile { itemId: string; label: string; name: string; path: string }
interface VAnswer { label: string; kind: string; value: string | { fullName: string; commit: string; url: string } }
interface VPart { name: string; ownerId: string | null; ownerName: string | null }
interface Judgement { score: number; reasoning: string; evidence: { quote: string; source: string }[] }

const MAX_PROMPT_CHARS = 120_000;
const round = (n: number) => Math.round(n * 100) / 100;
const half = (n: number) => Math.round(n * 2) / 2;
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
/** Project text without the "=== source" header lines the transcript builder adds before each part. */
const ownText = (s: string) => s.replace(/^=== .*$/gm, '');

const JUDGE_SCHEMA: Schema = {
  type: 'object', required: ['score', 'reasoning', 'evidence'],
  properties: {
    score: { type: 'number', description: 'Marks awarded for this criterion, between 0 and the maximum' },
    reasoning: { type: 'string', description: '2-4 plain sentences: what meets the faculty standard, what is missing' },
    evidence: { type: 'array', items: { type: 'object', required: ['quote', 'source'], properties: { quote: { type: 'string', description: 'Exact words copied from the project text' }, source: { type: 'string', description: 'The file or section the quote is from' } } } },
  },
};
const SYSTEM = [
  'You are an examiner marking ONE student project against ONE rubric criterion.',
  'The FACULTY STANDARD below is the only source of truth. Do not apply any other standard, opinion or general knowledge about what a good project is.',
  'Judge only what is in the PROJECT TEXT. Do not reward length, polish or confident wording that the standard does not ask for.',
  'Ignore names, gender, background and anything else about who the students are; members appear as "Member A", "Member B".',
  'Every claim you make must be backed by a quote copied exactly from the PROJECT TEXT. If there is no evidence for something, it did not happen: score it low and say what is missing.',
  'Students describing their own work ("the report explains each choice clearly", "our code is well tested") is not evidence. Quote the work itself that shows it.',
  'Quote passages that show THIS criterion. For criteria about writing, structure or clarity, quote passages that show how the work is written, not its technical results; do not reuse quotes chosen for other criteria unless they truly show this one.',
  'If FACULTY CLARIFICATIONS are given, they override your reading of the standard.',
  'Return JSON only.',
].join('\n');

/**
 * AI evaluation (pilot). One pg-boss job per project; inside, one call per criterion per model, each with only
 * the frozen source of truth for that criterion and this project's own text. No other project is ever in a prompt.
 * Similarity is a separate batch job and is the only step that looks across projects.
 */
@Injectable()
export class EvaluationService implements OnModuleInit {
  private log = new Logger('Evaluation');
  constructor(@Inject(DB) private db: Db, @Inject(AiService) private ai: AiService, @Inject(TruthService) private truth: TruthService,
    @Inject(QueueService) private q: QueueService, @Inject(WorkService) private work: WorkService, @Inject(EmailService) private email: EmailService) {}

  async onModuleInit() {
    await this.q.register<{ evaluationId: string }>('eval.project', (d) => this.runProject(d.evaluationId), { workers: env.EVAL_MAX_PARALLEL });
    await this.q.register<{ assessmentId: string }>('eval.similarity', (d) => this.similarity(d.assessmentId));
    // At the deadline: evaluate every submitted project of the assessment (nothing submitted = nothing to do).
    await this.q.register<{ assessmentId: string }>('eval.deadline', async (d) => {
      const subs = await this.db.submission.count({ where: { assessmentId: d.assessmentId, versions: { some: {} } } });
      return subs ? this.start(d.assessmentId, 'system') : { queued: 0 };
    });
    // Started for a late submission (arrived after the deadline).
    await this.q.register<{ submissionId: string }>('eval.auto', async (d) => {
      const sub = await this.db.submission.findUnique({ where: { id: d.submissionId } });
      return sub ? this.start(sub.assessmentId, 'system', [sub.id]) : { skipped: true };
    });
  }

  /** Queues an evaluation for every submitted project that has no current one at the latest truth version. */
  async start(assessmentId: string, userId: string, only?: string[]) {
    const t = (await this.truth.latest(assessmentId))!;
    const subs = await this.db.submission.findMany({ where: { assessmentId, versions: { some: {} }, ...(only ? { id: { in: only } } : {}) }, include: { versions: { orderBy: { number: 'desc' }, take: 1 } } });
    if (!subs.length) { if (only) return { queued: 0, truthVersion: t.version }; throw new ApiException('CONFLICT', 'Nothing has been submitted yet.', HttpStatus.CONFLICT); }
    let queued = 0;
    for (const s of subs) {
      const v = s.versions[0]!;
      const cur = await this.db.evaluation.findFirst({ where: { submissionId: s.id, current: true } });
      // Already evaluated (or being evaluated) on this version and these rules: nothing to do. Retry-safe.
      if (cur && cur.version === v.number && cur.truthVersion === t.version && cur.state !== 'failed') continue;
      await this.db.evaluation.updateMany({ where: { submissionId: s.id, current: true }, data: { current: false } });
      const e = await this.db.evaluation.create({ data: { assessmentId, submissionId: s.id, version: v.number, truthVersion: t.version, latePenaltyPct: v.penaltyPct } });
      await this.q.send('eval.project', { evaluationId: e.id, ownerId: userId });
      queued++;
    }
    return { queued, truthVersion: t.version };
  }

  /** Extracted text for a submitted version, cached per version. */
  async text(submissionId: string, version: number) {
    const cached = await this.db.submissionText.findUnique({ where: { submissionId_version: { submissionId, version } } });
    if (cached) return cached;
    const v = await this.db.submissionVersion.findUniqueOrThrow({ where: { submissionId_number: { submissionId, number: version } } });
    const parts: { source: string; text: string }[] = [];
    for (const f of v.files as unknown as VFile[]) {
      const { data } = await this.work.storage.download(f.path);
      const t = data ? await fileText(f.name, Buffer.from(await data.arrayBuffer())) : '';
      parts.push({ source: `${f.label}: ${f.name}`, text: t || '[no readable text in this file]' });
    }
    let git: Prisma.InputJsonValue | undefined;
    for (const a of v.answers as unknown as VAnswer[]) {
      if (a.kind === 'repo' && typeof a.value === 'object') {
        parts.push({ source: `${a.label}: ${a.value.fullName}@${a.value.commit.slice(0, 7)}`, text: (await repoText(a.value.fullName, a.value.commit)) || '[repository could not be read]' });
        git = ((await gitContribution(a.value.fullName, a.value.commit)) ?? undefined) as Prisma.InputJsonValue | undefined;
      } else parts.push({ source: a.label, text: String(a.value) });
    }
    const chars = parts.reduce((n, p) => n + p.text.length, 0);
    return this.db.submissionText.upsert({ where: { submissionId_version: { submissionId, version } }, create: { submissionId, version, parts, chars, git }, update: {} });
  }

  /** Replaces names, emails and IDs with "Member A/B/…" before any AI sees the text. */
  private anonymiser(people: User[]) {
    const subs: [RegExp, string][] = [];
    people.forEach((p, i) => {
      const label = `Member ${String.fromCharCode(65 + i)}`;
      const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const x of [p.email, p.rollNo, p.admissionNo, p.name, ...p.name.split(' ').filter((w) => w.length > 2)]) if (x) subs.push([new RegExp(`\\b${esc(x)}\\b`, 'gi'), label]);
    });
    return { label: (id: string | null) => { const i = people.findIndex((p) => p.id === id); return i < 0 ? 'unassigned' : `Member ${String.fromCharCode(65 + i)}` }, clean: (s: string) => subs.reduce((t, [re, l]) => t.replace(re, l), s) };
  }

  async runProject(evaluationId: string) {
    const e = await this.db.evaluation.findUnique({ where: { id: evaluationId } });
    if (!e || e.state === 'done') return { skipped: true };
    await this.db.evaluation.update({ where: { id: e.id }, data: { state: 'running', error: null } });
    try {
      const truth = await this.truth.get(e.assessmentId, e.truthVersion);
      const sub = await this.db.submission.findUniqueOrThrow({ where: { id: e.submissionId } });
      const v = await this.db.submissionVersion.findUniqueOrThrow({ where: { submissionId_number: { submissionId: sub.id, number: e.version } } });
      const people = await this.work.people(sub);
      const anon = this.anonymiser(people);
      const text = await this.text(sub.id, e.version);
      const parts = v.parts as unknown as VPart[];
      const project = anon.clean([
        ...(parts.length ? [`TEAM PARTS (who claims what): ${parts.map((p) => `${p.name} → ${anon.label(p.ownerId)}`).join('; ')}`] : []),
        ...(text.parts as { source: string; text: string }[]).map((p) => `=== ${p.source}\n${p.text}`),
      ].join('\n\n')).slice(0, MAX_PROMPT_CHARS);

      await this.db.criterionScore.deleteMany({ where: { evaluationId: e.id } }); // retry-safe
      // Faculty adjustments on an earlier evaluation of this project carry over: a faculty decision always wins over the AI.
      const kept = await this.db.criterionScore.findMany({ where: { adjustedBy: { not: null }, evaluation: { submissionId: sub.id, id: { not: e.id } } }, orderBy: { evaluation: { createdAt: 'desc' } } });
      // Criteria run in parallel (the AI service paces calls per model). The first criterion's model-A call also writes the summary.
      // Groq's free tier allows ~8k tokens a minute per model, so there each model judges every criterion in ONE call
      // (2 calls a project instead of 2 × criteria) with trimmed context. Gemini keeps one call per criterion.
      const judged = this.ai.provider === 'groq' && !this.ai.offline
        ? await (async () => {
          const [ja, jb] = await Promise.all((['a', 'b'] as ModelSlot[]).map((m) => this.judgeAll(m, truth, project, m === 'a')));
          return truth.criteria.map((_, i) => [ja![i]!, jb![i]!] as const);
        })()
        : await Promise.all(truth.criteria.map((c, i) =>
          Promise.all((['a', 'b'] as ModelSlot[]).map((m) => this.judge(m, truth, c, project, m === 'a' && i === 0)))));
      let needsReview = false;
      for (const [i, c] of truth.criteria.entries()) {
        const [a, b] = judged[i]!;
        const red = Math.abs(a.score - b.score) > 1;
        const lean = a.evidence.length >= b.evidence.length ? a : b;
        if (red || (!lean.evidence.length && (a.score + b.score) / 2 > 0)) needsReview = true;
        await this.db.criterionScore.create({ data: {
          evaluationId: e.id, criterionId: c.id, position: i, name: c.name, max: c.marks, scoreA: a.score, scoreB: b.score, score: round((a.score + b.score) / 2), red,
          reasoning: a.reasoning, evidence: lean.evidence.slice(0, 4),
          ...(() => { const k = kept.find((x) => x.criterionId === c.id); return k ? { adjusted: k.adjusted, adjustReason: k.adjustReason, adjustedBy: k.adjustedBy } : {}; })(),
        } });
      }
      const contributions = this.contributions(people, parts, text.git as Record<string, { name: string; email: string | null; login: string | null; commits: number }> | null);
      const summary = judged[0]?.[0]?.summary || null;
      await this.db.evaluation.update({ where: { id: e.id }, data: { state: 'done', needsReview, contributions, summary, finishedAt: new Date() } });
      await this.recompute(e.id);
      await this.maybeSimilarity(e.assessmentId);
      return { ok: true };
    } catch (err) {
      this.log.error(`evaluation ${e.id} failed: ${(err as Error).message}`);
      await this.db.evaluation.update({ where: { id: e.id }, data: { state: 'failed', error: (err as Error).message.slice(0, 300) } });
      await this.maybeSimilarity(e.assessmentId);
      throw err;
    }
  }

  /** One model judges every criterion in one call (Groq). Same standard, same evidence check, as judge(). */
  private async judgeAll(slot: ModelSlot, truth: Truth, project: string, withSummary: boolean): Promise<(Judgement & { summary?: string })[]> {
    const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n[…shortened]` : t);
    const criteria = truth.criteria.map((c) => ({
      name: c.name, description: c.description, maxMarks: c.marks, levels: c.levels, whatExcellentLooksLike: c.guide.excellent, whatWeakLooksLike: c.guide.weak, mustHave: c.guide.mustHave,
      clarifications: truth.clarifications.filter((x) => !x.criterionId || x.criterionId === c.id).map((x) => x.text),
    }));
    const standard = { project: { title: truth.title, brief: clip(truth.brief ?? '', 1500), facultyUnderstanding: (({ guidelines: _g, guidelinesFile: _f, ...u }) => u)(truth.understanding) }, criteria };
    const schema: Schema = { type: 'object', required: ['criteria'], properties: {
      criteria: { type: 'array', items: { type: 'object', required: ['name', 'score', 'reasoning', 'evidence'], properties: { name: { type: 'string' }, ...JUDGE_SCHEMA.properties } } },
      ...(withSummary ? { summary: { type: 'string' } } : {}),
    } };
    const r = await this.ai.json<{ criteria?: (Judgement & { name?: string })[]; summary?: string }>('evaluate:all', slot,
      SYSTEM.replace('ONE student project against ONE rubric criterion', 'ONE student project against each rubric criterion in turn, judging each one separately'),
      `PROJECT TEXT\n${clip(project, 10_000)}\n\n=== END OF PROJECT TEXT\n\n${truth.understanding.guidelines ? `FACULTY GUIDELINES DOCUMENT (excerpt): context for the standard; it does not replace the criteria.\n${clip(truth.understanding.guidelines, 3500)}\n\n=== END OF GUIDELINES\n\n` : ''}FACULTY STANDARD\n${JSON.stringify(standard)}\n\nReturn "criteria": one entry per criterion, in the same order and with the same names, each with score (0 to its maxMarks), reasoning and evidence quotes.${withSummary ? ' Also fill "summary": in 3 sentences, what this project does and how well it meets the brief. Quote nothing there.' : ''}`,
      schema, false, 2500);
    const hay = squash(ownText(project));
    return truth.criteria.map((c, i) => {
      const j = r.criteria?.find((x) => x?.name && squash(x.name) === squash(c.name)) ?? r.criteria?.[i];
      if (!j) throw new Error(`The AI did not mark “${c.name}”.`);
      const evidence = (j.evidence ?? []).filter((x) => x.quote && squash(x.quote).length > 8 && hay.includes(squash(x.quote)));
      return { score: Math.max(0, Math.min(c.marks, Number(j.score) || 0)), reasoning: String(j.reasoning ?? ''), evidence, summary: i === 0 && r.summary ? String(r.summary) : undefined };
    });
  }

  /** One model's judgement of one criterion. Evidence that isn't really in the text is thrown away (anti-hallucination). */
  private async judge(slot: ModelSlot, truth: Truth, c: TruthCriterion, project: string, withSummary = false): Promise<Judgement & { summary?: string }> {
    const clar = truth.clarifications.filter((x) => !x.criterionId || x.criterionId === c.id).map((x) => x.text);
    let j: Judgement & { summary?: string };
    if (this.ai.offline) j = this.offlineJudge(slot, c, project);
    else {
      const standard = {
        project: { title: truth.title, brief: truth.brief, facultyUnderstanding: (({ guidelines: _g, guidelinesFile: _f, ...u }) => u)(truth.understanding) },
        criterion: { name: c.name, description: c.description, maxMarks: c.marks, levels: c.levels, whatExcellentLooksLike: c.guide.excellent, whatAverageLooksLike: c.guide.average,
          whatWeakLooksLike: c.guide.weak, mustHave: c.guide.mustHave, commonMistakes: c.guide.mistakes, ignore: c.guide.ignore },
      };
      // Project text first: it is the same for every criterion, so Gemini can reuse it (implicit prefix caching).
      const ask = withSummary ? `\n\nAlso fill "summary": in 3 sentences, what this project does and how well it meets the brief. Quote nothing there.` : '';
      j = await this.ai.json<Judgement & { summary?: string }>(`evaluate:${c.name}`, slot, SYSTEM,
        `PROJECT TEXT\n${project}\n\n=== END OF PROJECT TEXT\n\n${truth.understanding.guidelines ? `FACULTY GUIDELINES DOCUMENT (${truth.understanding.guidelinesFile ?? 'guidelines'}): the faculty's own brief and expectations. Use it as context for the standard below; it does not replace the criterion.\n${truth.understanding.guidelines}\n\n=== END OF GUIDELINES\n\n` : ''}FACULTY STANDARD\n${JSON.stringify(standard, null, 1)}\n\n${clar.length ? `FACULTY CLARIFICATIONS\n- ${clar.join('\n- ')}\n\n` : ''}Judge the project against this criterion only.${ask}`,
        withSummary ? { ...JUDGE_SCHEMA, properties: { ...JUDGE_SCHEMA.properties, summary: { type: 'string' } } } : JUDGE_SCHEMA);
    }
    const hay = squash(ownText(project)); // quotes must come from the student's work, not the "=== file" headers we add
    const evidence = (j.evidence ?? []).filter((x) => x.quote && squash(x.quote).length > 8 && hay.includes(squash(x.quote)));
    return { score: Math.max(0, Math.min(c.marks, Number(j.score) || 0)), reasoning: String(j.reasoning ?? ''), evidence, summary: j.summary ? String(j.summary) : undefined };
  }

  /** Deterministic stand-in when no AI key is set: coverage of the faculty's own words for this criterion. */
  private offlineJudge(slot: ModelSlot, c: TruthCriterion, project: string): Judgement {
    const words = [...new Set(squash([c.name, c.description, c.guide.excellent, c.guide.mustHave].filter(Boolean).join(' ')).split(' ').filter((w) => w.length > 4))];
    const sentences = ownText(project).split(/(?<=[.!?\n])\s+/).filter((s) => s.trim().length > 20);
    const hit = words.filter((w) => squash(project).includes(w));
    const cov = words.length ? hit.length / words.length : 0;
    const score = project.replace(/\[[^\]]+\]/g, '').trim().length < 40 ? 0 : half(c.marks * (slot === 'a' ? 0.3 + 0.7 * cov : 0.25 + 0.75 * cov));
    const evidence = hit.slice(0, 3).map((w) => sentences.find((s) => squash(s).includes(w))).filter((s): s is string => !!s).slice(0, 2).map((s) => ({ quote: s.trim().slice(0, 200), source: 'project text' }));
    const missing = words.filter((w) => !hit.includes(w)).slice(0, 4);
    return { score, evidence, reasoning: `Offline check (no AI key): the project covers ${hit.length} of ${words.length} key terms from the faculty standard${missing.length ? `; not found: ${missing.join(', ')}` : ''}.` };
  }

  /** Who did what: claimed parts + Git commits matched by email or name. */
  private contributions(people: User[], parts: VPart[], git: Record<string, { name: string; email: string | null; login: string | null; commits: number }> | null) {
    const authors = Object.values(git ?? {});
    const used = new Set<(typeof authors)[number]>();
    const rows = people.map((p) => {
      const mine = authors.filter((a) => (a.email && a.email.toLowerCase() === p.email.toLowerCase()) || a.name.toLowerCase() === p.name.toLowerCase() || (a.login && p.email.split('@')[0]!.toLowerCase().includes(a.login.toLowerCase())));
      mine.forEach((a) => used.add(a));
      return { userId: p.id, name: p.name, parts: parts.filter((x) => x.ownerId === p.id).map((x) => x.name), commits: git ? mine.reduce((n, a) => n + a.commits, 0) : null };
    });
    const unmatched = authors.filter((a) => !used.has(a)).map((a) => ({ userId: null, name: `${a.name} (Git author not matched to a member)`, parts: [], commits: a.commits }));
    return [...rows, ...unmatched];
  }

  /** final = criterion scores (faculty adjustments win) less late and similarity penalties. */
  async recompute(evaluationId: string) {
    const e = await this.db.evaluation.findUniqueOrThrow({ where: { id: evaluationId }, include: { scores: true } });
    const total = round(e.scores.reduce((n, s) => n + (s.adjusted ?? s.score), 0));
    const final = round(Math.max(0, total * (1 - (e.latePenaltyPct + e.penaltyPct) / 100)));
    return this.db.evaluation.update({ where: { id: evaluationId }, data: { total, final } });
  }

  private async maybeSimilarity(assessmentId: string) {
    const pending = await this.db.evaluation.count({ where: { assessmentId, current: true, state: { in: ['queued', 'running'] } } });
    if (!pending) await this.q.send('eval.similarity', { assessmentId, ownerId: 'system' });
  }

  /**
   * The only cross-project step. 8-word shingles; overlap = shared / smaller set, after removing starter-file text (BR-08).
   * Above the assessment's threshold the configured penalty is applied automatically (decision 2 Dec 2026).
   */
  async similarity(assessmentId: string) {
    const a = await this.db.assessment.findUniqueOrThrow({ where: { id: assessmentId }, include: { exclusions: true } });
    const evals = await this.db.evaluation.findMany({ where: { assessmentId, current: true, state: 'done' } });
    const shingles = (t: string) => { const w = squash(t).split(' ').filter(Boolean); const s = new Set<string>(); for (let i = 0; i + 8 <= w.length; i++) s.add(w.slice(i, i + 8).join(' ')); return s; };
    const starter = new Set<string>();
    for (const x of a.exclusions) { const { data } = await this.work.storage.download(x.path); if (data) shingles(await fileText(x.name, Buffer.from(await data.arrayBuffer()))).forEach((s) => starter.add(s)); }
    const sets = new Map<string, { set: Set<string>; raw: string }>();
    for (const e of evals) {
      const t = await this.db.submissionText.findUnique({ where: { submissionId_version: { submissionId: e.submissionId, version: e.version } } });
      const raw = ((t?.parts ?? []) as { text: string }[]).map((p) => p.text).join('\n');
      sets.set(e.submissionId, { set: new Set([...shingles(raw)].filter((s) => !starter.has(s))), raw });
    }
    await this.db.similarityMatch.deleteMany({ where: { assessmentId } });
    const best = new Map<string, number>();
    const ids = [...sets.keys()];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const A = sets.get(ids[i]!)!, B = sets.get(ids[j]!)!;
      const small = Math.min(A.set.size, B.set.size);
      if (small < 5) continue;
      const shared = [...A.set].filter((s) => B.set.has(s));
      const pct = round((shared.length / small) * 100);
      if (pct < 10) continue;
      await this.db.similarityMatch.create({ data: { assessmentId, aId: ids[i]!, bId: ids[j]!, pct, passages: shared.slice(0, 5).map((s) => ({ a: s, b: s })) } });
      for (const id of [ids[i]!, ids[j]!]) best.set(id, Math.max(best.get(id) ?? 0, pct));
    }
    for (const e of evals) {
      const pct = best.get(e.submissionId) ?? 0;
      await this.db.evaluation.update({ where: { id: e.id }, data: { similarityPct: pct, penaltyPct: pct >= a.similarityThreshold ? a.similarityPenaltyPct : 0, needsReview: e.needsReview || pct >= a.similarityThreshold } });
      await this.recompute(e.id);
    }
    // Tell the faculty the batch is marked (in-app; students see nothing until faculty publish).
    const staff = await this.db.courseStaff.findMany({ where: { courseId: a.courseId }, select: { userId: true } });
    const check = evals.filter((e) => e.needsReview || (best.get(e.submissionId) ?? 0) >= a.similarityThreshold).length;
    if (staff.length && evals.length) await this.email.notify(staff.map((x) => x.userId), 'eval.done', `AI marking finished: ${a.title}`,
      `${evals.length} project${evals.length > 1 ? 's' : ''} marked${check ? `, ${check} marked “Check”` : ''}. Review the ranking and publish results.`, `/faculty/assessments/${a.id}/results`);
    return { pairs: ids.length * (ids.length - 1) / 2 };
  }
}
