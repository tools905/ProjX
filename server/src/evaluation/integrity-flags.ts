import { DEFAULT_POLICY, INTEGRITY_FLAG_CODES, integrityFlags, type IntegrityReport, type Policy } from '@projx/shared';
import type { Prisma } from '@prisma/client';
import type { Db } from '../common/db';

/** The programme's integrity limits (Settings → Integrity), or the defaults. */
export async function integrityLimits(db: Db, assessmentId: string): Promise<Policy['integrity']> {
  const a = await db.assessment.findUnique({ where: { id: assessmentId }, select: { course: { select: { term: { select: { programmeId: true } } } } } });
  const programmeId = a?.course.term.programmeId;
  const p = programmeId ? await db.programmePolicy.findFirst({ where: { programmeId }, orderBy: { version: 'desc' } }) : null;
  return { ...DEFAULT_POLICY.integrity, ...((p?.data as Policy | undefined)?.integrity ?? {}) };
}

/**
 * F-EVAL-16: re-derive the integrity flags of a project's current evaluation from its integrity report and its members'
 * viva authorship, and put it in "Check" when any is new. Idempotent: safe to run again after each check or viva.
 * Never changes a mark. Other flags (e.g. INJECTION_ATTEMPT) are kept.
 */
export async function applyIntegrityFlags(db: Db, evaluationId: string) {
  const e = await db.evaluation.findUnique({ where: { id: evaluationId } });
  if (!e || !e.current || e.state !== 'done') return [];
  const lim = await integrityLimits(db, e.assessmentId);
  const vivas = await db.vivaSession.findMany({ where: { assessmentId: e.assessmentId, submissionId: e.submissionId, practice: false, scoring: 'done', status: { not: 'superseded' }, authorship: { not: null } }, select: { authorship: true, userId: true } });
  const names = new Map((await db.user.findMany({ where: { id: { in: vivas.map((v) => v.userId) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const found = integrityFlags((e.integrity ?? null) as unknown as IntegrityReport | null, vivas.map((v) => ({ name: names.get(v.userId) ?? 'A member', pct: v.authorship! })), lim);
  const old = ((e.flags ?? []) as { code: string; detail: string }[]);
  const others = old.filter((f) => !(INTEGRITY_FLAG_CODES as readonly string[]).includes(f.code));
  const before = new Set(old.map((f) => f.code));
  const isNew = found.some((f) => !before.has(f.code));
  await db.evaluation.update({ where: { id: e.id }, data: {
    flags: [...others, ...found] as unknown as Prisma.InputJsonValue,
    ...(isNew ? { needsReview: true, approvedAt: null, approvedBy: null } : {}),
  } });
  return found;
}
