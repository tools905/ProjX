import { lsRemote } from '../ai/github-public';
import { HttpStatus, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { DeliverableItem, Prisma } from '@prisma/client';
import { CLAIM_WINDOW_H, FILE_TYPE_EXT, lateness, parseGithub, type FileType } from '@projx/shared';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException } from '../common/errors';
import { env } from '../env';
import { QueueService } from '../queue/queue.service';
import { first, iso, ist, WorkService, type StudentAssessment } from './work.service';

type LatePolicy = { allowed: boolean; graceDays: number; penaltyPctPerDay: number } | null;
export interface RepoAnswer { url: string; fullName: string; branch: string; commit: string; checkedAt: string }
interface VersionFile { itemId: string; label: string; name: string; size: number; sha256: string; path: string }
interface VersionAnswer { itemId: string; label: string; kind: string; value: string | RepoAnswer }

const subInclude = {
  files: { orderBy: { createdAt: 'asc' } },
  versions: { orderBy: { number: 'desc' } },
  parts: { orderBy: { position: 'asc' }, include: { owner: true, reviews: true } },
  declarations: true,
} satisfies Prisma.SubmissionInclude;
export type FullSubmission = Prisma.SubmissionGetPayload<{ include: typeof subInclude }>;

/** Checks a file's first bytes against its extension. This is the M3 "scan" (ClamAV comes later behind the same call). */
export function sniff(ext: string, head: Uint8Array): boolean {
  const starts = (...b: number[]) => b.every((x, i) => head[i] === x);
  if (ext === 'pdf') return starts(0x25, 0x50, 0x44, 0x46);
  if (['docx', 'pptx', 'xlsx', 'zip'].includes(ext)) return starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06);
  if (ext === 'png') return starts(0x89, 0x50, 0x4e, 0x47);
  if (ext === 'jpg' || ext === 'jpeg') return starts(0xff, 0xd8, 0xff);
  // Code and text: no executable headers and no NUL bytes.
  if (starts(0x4d, 0x5a) || starts(0x7f, 0x45, 0x4c, 0x46) || starts(0x50, 0x4b, 0x03, 0x04)) return false;
  return !head.slice(0, 8192).includes(0);
}
export const extOf = (name: string) => name.toLowerCase().split('.').pop() ?? '';
export const allowedExt = (types: FileType[]) => types.flatMap((t) => FILE_TYPE_EXT[t]);

@Injectable()
export class SubmissionService implements OnModuleInit {
  private log = new Logger('Submissions');
  constructor(@Inject(DB) private db: Db, @Inject(WorkService) private work: WorkService, @Inject(EmailService) private email: EmailService, @Inject(QueueService) private q: QueueService) {}

  async onModuleInit() {
    await this.q.register<{ submissionId: string; number: number }>('submission.process', (d) => this.process(d.submissionId, d.number));
  }

  /** The caller's assessment, team and submission (created on first use). Team work needs a team first. */
  async context(u: AuthUser, assessmentId: string, create = true) {
    const { a } = await this.work.forStudent(u, assessmentId);
    const team = a.mode === 'team' ? await this.work.teamOf(a.id, u.id) : null;
    if (a.mode === 'team' && !team) throw new ApiException('CONFLICT', 'Join or create a team first. Your team submits together.', HttpStatus.CONFLICT);
    const ownerKey = team?.id ?? u.id;
    let s = await this.db.submission.findUnique({ where: { assessmentId_ownerKey: { assessmentId, ownerKey } }, include: subInclude });
    // Two first loads at once both reach the upsert; the loser gets P2002 (unique), so read the winner's row (12 Dec 2026).
    if (!s && create) s = await this.db.submission.upsert({ where: { assessmentId_ownerKey: { assessmentId, ownerKey } }, create: { assessmentId, ownerKey, teamId: team?.id ?? null, userId: team ? null : u.id }, update: {}, include: subInclude })
      .catch(async (e: { code?: string }) => { if (e?.code !== 'P2002') throw e; return this.db.submission.findUniqueOrThrow({ where: { assessmentId_ownerKey: { assessmentId, ownerKey } }, include: subInclude }); });
    return { a, team, s: s! };
  }

  async reload(id: string) { return this.db.submission.findUniqueOrThrow({ where: { id }, include: subInclude }); }

  /** Where the deadline stands now. */
  window(a: StudentAssessment) {
    const now = new Date();
    if (a.opensAt && now < a.opensAt) return { state: 'not_open' as const, text: `Submitting opens ${ist(a.opensAt)}.` };
    const l = lateness(now, a.dueAt!, a.latePolicy as LatePolicy);
    if (l.blocked) return { state: 'closed' as const, text: 'Submissions are closed for this assessment.' };
    if (l.late) return { state: 'late' as const, text: `The due date has passed. Late work is accepted now with ${l.penaltyPct}% off.` };
    return { state: 'open' as const, text: '' };
  }

  /** Why the student can't replace their submission now, or null if they can (once, before the deadline). */
  cannotReplace(a: StudentAssessment, s: { versions: unknown[]; needsUpdate: boolean }) {
    if (s.needsUpdate && a.dueAt && new Date() < a.dueAt) return null;
    if (a.dueAt && new Date() >= a.dueAt) return 'The deadline has passed, so your submission can’t be replaced.';
    if (s.versions.length >= 2) return 'You have already replaced your submission once. Only one resubmission is allowed.';
    return null;
  }

  claimWindowEnd(a: StudentAssessment) { return new Date(a.dueAt!.getTime() + CLAIM_WINDOW_H * 36e5); }

  /** What still stops the submit, in plain words. Empty = ready. */
  checklist(a: StudentAssessment, s: FullSubmission, members: { id: string; name: string }[]) {
    const out: { ok: boolean; text: string }[] = [];
    const answers = s.answers as Record<string, unknown>;
    // One upload is enough (4 Dec 2026): once a file is uploaded, required written answers and links are optional.
    const uploaded = s.files.some((f) => !!f.sha256);
    for (const item of a.deliverables) {
      const files = s.files.filter((f) => f.itemId === item.id);
      const v = answers[item.id];
      const has = item.kind === 'file' ? files.length > 0 : item.kind === 'repo' ? !!(v as RepoAnswer | undefined)?.commit : typeof v === 'string' && v.trim().length > 0;
      if (item.kind === 'file' && files.some((f) => !f.sha256)) out.push({ ok: false, text: `Wait for “${item.label}” to finish uploading.` });
      if (item.required && (item.kind === 'file' || !uploaded || has)) out.push({ ok: has, text: has ? `${item.label} added` : `Add ${item.label.toLowerCase()}` });
      if (item.kind === 'text' && typeof v === 'string') {
        const max = (item.config as { maxWords: number | null }).maxWords;
        const words = v.trim().split(/\s+/).filter(Boolean).length;
        if (max && words > max) out.push({ ok: false, text: `${item.label} is ${words} words. The limit is ${max}.` });
      }
    }
    if (a.mode === 'team') {
      // Team size is the most members a team can have; a smaller team can still submit (4 Dec 2026).
      // Listing parts and who built them is optional for teams (4 Dec 2026): it helps faculty but never blocks submitting.
      const unowned = s.parts.filter((p) => !p.ownerId);
      if (s.parts.length) out.push({ ok: true, text: unowned.length ? `Optional: give ${unowned.map((p) => `“${p.name}”`).join(', ')} an owner` : 'Every part has an owner' });
    }
    // One confirmation is enough: whoever submits confirms the work is the team's own (4 Dec 2026).
    const declared = new Set(s.declarations.map((d) => d.userId));
    const anyone = members.some((m) => declared.has(m.id));
    out.push({ ok: anyone, text: anyone ? (a.mode === 'team' ? 'Your team confirmed it is your own work' : 'You confirmed it is your own work') : a.mode === 'team' ? 'Confirm it is your team’s own work' : 'Confirm it is your own work' });
    return out;
  }

  /** Checks a public GitHub repository and pins the default branch's latest commit. */
  async github(url: string, timeoutMs = 8000): Promise<RepoAnswer> {
    const p = parseGithub(url);
    if (!p) throw new ApiException('VALIDATION', 'Paste a GitHub link like https://github.com/your-team/project.', HttpStatus.BAD_REQUEST);
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'projx' };
    if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
    const get = async (path: string) => {
      const r = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
      if (!r) throw new ApiException('INTERNAL', 'GitHub did not answer. Try again in a minute.', HttpStatus.BAD_GATEWAY);
      if (r.status === 404) throw new ApiException('VALIDATION', 'We can’t see this repository. Check the link, and make sure it is public.', HttpStatus.BAD_REQUEST);
      if (!r.ok) throw new ApiException('INTERNAL', 'GitHub is busy. Try again in a minute.', HttpStatus.BAD_GATEWAY);
      return r.json() as Promise<Record<string, unknown>>;
    };
    try {
      const repo = await get(`/repos/${p.owner}/${p.repo}`);
      if (repo.private) throw new ApiException('VALIDATION', 'This repository is private. Make it public, or ask your faculty.', HttpStatus.BAD_REQUEST);
      const branch = String(repo.default_branch);
      const commit = await get(`/repos/${p.owner}/${p.repo}/commits/${encodeURIComponent(branch)}`);
      return { url: String(repo.html_url), fullName: String(repo.full_name), branch, commit: String(commit.sha), checkedAt: new Date().toISOString() };
    } catch (err) {
      // The API is rate-limited per IP; git's own endpoint is not, so a busy API never blocks a student (5 Dec 2026).
      if (!(err instanceof ApiException) || err.getStatus() !== HttpStatus.BAD_GATEWAY) throw err;
      const full = `${p.owner}/${p.repo}`;
      const ref = await lsRemote(full, timeoutMs).catch(() => { throw new ApiException('INTERNAL', 'GitHub did not answer. Try again in a minute.', HttpStatus.BAD_GATEWAY); });
      if (!ref) throw new ApiException('VALIDATION', 'We can’t see this repository. Check the link, and make sure it is public and not empty.', HttpStatus.BAD_REQUEST);
      return { url: `https://github.com/${full}`, fullName: full, branch: ref.branch, commit: ref.commit, checkedAt: new Date().toISOString() };
    }
  }

  /** Final submit: freezes a version, emails the receipt to everyone on it, queues processing. */
  async submit(u: AuthUser, a: StudentAssessment, s: FullSubmission) {
    if (s.status !== 'draft') throw new ApiException('CONFLICT', 'This is already submitted. Choose “Replace submission” to change it.', HttpStatus.CONFLICT);
    const w = this.window(a);
    if (w.state === 'not_open' || w.state === 'closed') throw new ApiException('CONFLICT', w.text, HttpStatus.CONFLICT);
    const people = await this.work.people(s);
    const blocking = this.checklist(a, s, people).filter((c) => !c.ok);
    if (blocking.length) throw new ApiException('VALIDATION', blocking[0]!.text, HttpStatus.BAD_REQUEST, { checklist: blocking });

    const answers = s.answers as Record<string, unknown>;
    const out: VersionAnswer[] = [];
    for (const item of a.deliverables) {
      let v = answers[item.id];
      if (v === undefined || v === '') continue;
      // Repo: the receipt pins the commit the student checked and saw on screen ("Check and add" again to update it).
      // No GitHub call here, so the receipt is never held up by GitHub (BR-12: receipt in < 5 s).
      out.push({ itemId: item.id, label: item.label, kind: item.kind, value: v as string | RepoAnswer });
    }
    const labels = new Map(a.deliverables.map((d) => [d.id, d.label]));
    const files: VersionFile[] = s.files.filter((f) => labels.has(f.itemId)).map((f) => ({ itemId: f.itemId, label: labels.get(f.itemId)!, name: f.name, size: f.size, sha256: f.sha256!, path: f.path }));
    const now = new Date();
    const late = lateness(now, a.dueAt!, a.latePolicy as LatePolicy);
    const fingerprint = createHash('sha256').update(JSON.stringify({ files: files.map((f) => `${f.itemId}:${f.sha256}`).sort(), answers: out })).digest('hex');
    const istDay = new Date(now.getTime() + 330 * 6e4).toISOString().slice(2, 10).replace(/-/g, ''); // receipt dates follow IST, like the receipt itself
    const receiptCode = `PX-${istDay}-${randomBytes(4).toString('hex').toUpperCase()}`;
    const number = (s.versions[0]?.number ?? 0) + 1;
    await this.db.$transaction([
      this.db.submissionVersion.create({ data: {
        submissionId: s.id, number, receiptCode, submittedBy: u.id, submittedAt: now, late: late.late, lateDays: late.lateDays, penaltyPct: late.penaltyPct, fingerprint,
        files: files as unknown as Prisma.InputJsonValue, answers: out as unknown as Prisma.InputJsonValue,
        parts: s.parts.map((p) => ({ name: p.name, ownerId: p.ownerId, ownerName: p.owner?.name ?? null })),
      } }),
      this.db.submission.update({ where: { id: s.id }, data: { status: 'submitted', processing: 'received', processingNote: null, needsUpdate: false } }),
      this.db.declaration.deleteMany({ where: { submissionId: s.id } }),
    ]);
    await this.q.send('submission.process', { submissionId: s.id, number, ownerId: u.id });
    // Links are run by the evaluation itself (it calls the link runner before marking), so they are not queued here:
    // queuing both ran the same repo in two sandboxes at once.

    const lines = [
      `Receipt ${receiptCode}`, `Received ${ist(now)}${late.late ? `, ${late.lateDays} day${late.lateDays > 1 ? 's' : ''} late (${late.penaltyPct}% penalty)` : ', on time'}.`,
      ...files.map((f) => `${f.name}: SHA-256 ${f.sha256}`),
      ...out.filter((x) => x.kind === 'repo').map((x) => `${(x.value as RepoAnswer).fullName} at commit ${(x.value as RepoAnswer).commit.slice(0, 12)}`),
      `Fingerprint ${fingerprint}`,
    ];
    // Emails go out after the receipt is returned (the student sees it at once; BR-12 receipt < 5 s).
    void (async () => {
      for (const p of people) await this.email.send(p.email, 'submission.receipt', `Receipt: ${a.title}${number > 1 ? ` (version ${number})` : ''}`, [
        `Hello ${first(p.name)},`, `${p.id === u.id ? 'You' : u.name} submitted ${a.mode === 'team' ? 'your team’s work' : 'your work'} for ${a.title}. Keep this email as proof.`, ...lines,
      ], { label: 'View receipt', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}/submit` });
    })().catch((e) => this.log.error(`receipt email failed: ${(e as Error).message}`));
    return receiptCode;
  }

  /**
   * pg-boss job (F-SUB-06): re-reads every stored file and checks its fingerprint (the scan), then waits for M4's checks.
   * Idempotent: running it twice gives the same state. A failure notifies the students straight away when nudges are on (BR-50).
   */
  async process(submissionId: string, number: number) {
    const s = await this.db.submission.findUnique({ where: { id: submissionId }, include: { versions: { where: { number } }, assessment: true } });
    const v = s?.versions[0];
    if (!s || !v) return { skipped: true };
    const latest = await this.db.submissionVersion.findFirst({ where: { submissionId }, orderBy: { number: 'desc' } });
    if (latest?.number !== number) return { skipped: 'superseded' };
    const bad: string[] = [];
    for (const f of v.files as unknown as VersionFile[]) {
      const { data } = await this.work.storage.download(f.path);
      const sha = data ? createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') : null;
      if (sha !== f.sha256) bad.push(f.name);
    }
    if (bad.length) {
      await this.db.submission.update({ where: { id: submissionId }, data: { processing: 'failed', processingNote: `We could not read ${bad.join(', ')}.` } });
      await this.processingFailed(s.assessment.id, submissionId, bad);
      return { failed: bad };
    }
    await this.db.submission.update({ where: { id: submissionId }, data: { processing: 'scanned' } });
    await this.db.submission.update({ where: { id: submissionId }, data: { processing: 'waiting_checks' } });
    // AI evaluation starts as soon as the project is submitted (4 Dec 2026: no wait for the deadline). A replaced
    // submission is evaluated again; faculty see the result at once, students only after faculty publish (BR-02).
    await this.q.send('eval.auto', { submissionId, ownerId: 'system' });
    return { ok: true };
  }

  async processingFailed(assessmentId: string, submissionId: string, files: string[]) {
    const a = await this.db.assessment.findUniqueOrThrow({ where: { id: assessmentId } });
    if (!a.autoNudges) return;
    const s = await this.db.submission.findUniqueOrThrow({ where: { id: submissionId } });
    for (const p of await this.work.people(s)) {
      await this.email.send(p.email, 'nudge.processing_failed', `Action needed: ${a.title}`, [
        `Hello ${first(p.name)},`, `We could not process ${files.join(', ')} from your submission. Please upload ${files.length > 1 ? 'them' : 'it'} again and resubmit.`,
      ], { label: 'Open my submission', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}/submit` });
      await this.db.nudge.create({ data: { assessmentId, userId: p.id, kind: 'processing_failed' } });
    }
    this.log.warn(`processing failed for ${submissionId}`);
  }

  /** Student view of the submission. Never includes integrity results or scores (BR-02). */
  /**
   * Where this submission's AI evaluation is, without any marks (marks stay hidden until faculty publish, BR-02):
   * waiting (just submitted) → queued (position in line) → running (criteria done) → done.
   */
  /** Has this project's result been released? Only if it was first marked before the latest publish (later ones wait for "Publish again"). */
  async released(submissionId: string, publishedAt: Date | null) {
    if (!publishedAt) return false;
    const first = await this.db.evaluation.findFirst({ where: { submissionId }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } });
    return !!first && first.createdAt <= publishedAt;
  }

  async evaluationProgress(assessmentId: string, submissionId: string, resultsPublished: boolean, dueAt: Date | null) {
    const [e, total, running] = await Promise.all([
      this.db.evaluation.findFirst({ where: { submissionId, current: true }, select: { id: true, state: true, createdAt: true, integrity: true, similarityPct: true, _count: { select: { scores: true } } } }),
      this.db.rubricCriterion.count({ where: { assessmentId } }),
      this.db.evaluation.count({ where: { current: true, state: 'running' } }),
    ]);
    const base = { total, running, cap: env.EVAL_MAX_PARALLEL, published: resultsPublished, startsAt: null as string | null, position: null as number | null };
    if (!e) {
      // Evaluation starts on submit (4 Dec 2026), not at the deadline: no evaluation row yet just means it is about to queue.
      void dueAt;
      return { ...base, state: 'waiting' as const, done: 0, pct: 0 };
    }
    if (e.state === 'queued') {
      const ahead = await this.db.evaluation.count({ where: { current: true, state: 'queued', createdAt: { lt: e.createdAt } } });
      return { ...base, state: 'queued' as const, done: 0, pct: 0, position: ahead + 1 };
    }
    const done = e.state === 'done' ? total : Math.min(e._count.scores, total);
    // Whether the integrity checks have run: never their results, which wait for publishing (BR-02).
    return { ...base, state: e.state, done, pct: total ? Math.round((done / total) * 100) : 0, checks: e.integrity != null && e.similarityPct != null ? 'done' as const : 'pending' as const };
  }

  async view(u: AuthUser, a: StudentAssessment, s: FullSubmission) {
    const people = await this.work.people(s);
    const evaluation = s.versions.length ? await this.evaluationProgress(a.id, s.id, await this.released(s.id, a.resultsPublishedAt), a.dueAt) : null;
    const declared = new Set(s.declarations.map((d) => d.userId));
    const v = s.versions[0];
    const reviewers = new Map(people.map((p) => [p.id, p.name]));
    const now = new Date();
    const canReview = !!v && a.mode === 'team' && now <= this.claimWindowEnd(a);
    const w = this.window(a);
    return {
      assessment: { id: a.id, title: a.title, mode: a.mode, dueAt: iso(a.dueAt), course: `${a.course.code} ${a.course.name}`, window: w },
      items: a.deliverables.map((d: DeliverableItem) => ({ id: d.id, kind: d.kind, label: d.label, help: d.help, required: d.required, config: d.config, accept: d.kind === 'file' ? allowedExt((d.config as { types: FileType[] }).types).map((e) => `.${e}`).join(',') : null })),
      status: s.status, needsUpdate: s.needsUpdate,
      canEdit: s.status === 'draft' && w.state !== 'closed',
      files: s.files.map((f) => ({ id: f.id, itemId: f.itemId, name: f.name, size: f.size, sha256: f.sha256, ready: !!f.sha256 })),
      answers: s.answers,
      members: people.map((p) => ({ id: p.id, name: p.name, you: p.id === u.id, declared: declared.has(p.id) })),
      parts: s.parts.map((p) => {
        const reviews = p.reviews.map((r) => ({ id: r.id, by: reviewers.get(r.reviewerId) ?? 'Former member', byYou: r.reviewerId === u.id, verdict: r.verdict, reason: r.reason, resolution: r.resolution }));
        return { id: p.id, name: p.name, ownerId: p.ownerId, ownerName: p.owner?.name ?? null, yours: p.ownerId === u.id, reviews,
          disputed: reviews.some((r) => r.verdict === 'dispute' && !r.resolution), canReview: canReview && !!p.ownerId && p.ownerId !== u.id && !p.reviews.some((r) => r.reviewerId === u.id && r.resolvedAt) };
      }),
      checklist: s.status === 'draft' ? this.checklist(a, s, people) : [],
      claimWindowEndsAt: a.mode === 'team' ? iso(this.claimWindowEnd(a)) : null,
      processing: s.processing, processingNote: s.processingNote,
      receipt: v && {
        code: v.receiptCode, number: v.number, submittedAt: iso(v.submittedAt), submittedAtText: ist(v.submittedAt), submittedBy: reviewers.get(v.submittedBy) ?? 'A former member',
        late: v.late, lateDays: v.lateDays, penaltyPct: v.penaltyPct, fingerprint: v.fingerprint,
        files: (v.files as unknown as VersionFile[]).map(({ label, name, size, sha256 }) => ({ label, name, size, sha256 })),
        answers: (v.answers as unknown as VersionAnswer[]).map(({ label, kind, value }) => ({ label, kind, value })),
      },
      versions: s.versions.length,
      evaluation,
      replace: v ? { allowed: !this.cannotReplace(a, s), why: this.cannotReplace(a, s), left: Math.max(0, 2 - s.versions.length) } : null,
    };
  }
}
