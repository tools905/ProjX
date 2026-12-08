import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { DEFAULT_POLICY, DEFAULT_VIVA, type Policy, type VivaConfig, OUTCOMES_ENABLED } from '@projx/shared';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException, forbidden } from '../common/errors';

export const full = { course: { include: { term: { include: { programme: true } }, staff: true } }, sections: { include: { section: true } }, criteria: { orderBy: { position: 'asc' } }, exclusions: true, deliverables: { where: { removedAt: null }, orderBy: { position: 'asc' } } } satisfies Prisma.AssessmentInclude;
export type FullAssessment = Prisma.AssessmentGetPayload<{ include: typeof full }>;

/** Builder steps (4 Dec 2026): 1 Basics (incl. syllabus and project guidelines), 2 Rubric, 3 Publish. */
export interface Issue { step: 0 | 1 | 2 | 3; message: string }

@Injectable()
export class AssessmentsService {
  constructor(@Inject(DB) private db: Db) {}

  /** Loads an assessment the caller may manage (faculty on the course). */
  async own(u: AuthUser, id: string): Promise<FullAssessment> {
    const a = await this.db.assessment.findUnique({ where: { id }, include: full });
    if (!a) throw new ApiException('NOT_FOUND', 'Assessment not found.', HttpStatus.NOT_FOUND);
    if (u.activeRole !== 'faculty' || !a.course.staff.some((s) => s.userId === u.id)) throw forbidden('This assessment is not in one of your courses.');
    return a;
  }

  async policy(programmeId: string): Promise<{ version: number; data: Policy }> {
    const p = await this.db.programmePolicy.findFirst({ where: { programmeId }, orderBy: { version: 'desc' } });
    return { version: p?.version ?? 0, data: (p?.data as Policy) ?? DEFAULT_POLICY };
  }

  viva(a: { viva: unknown }): VivaConfig { return { ...DEFAULT_VIVA, ...((a.viva ?? {}) as Partial<VivaConfig>) }; }

  /** Everything that blocks publishing, each pointing at the builder step that fixes it. */
  async issues(a: FullAssessment): Promise<Issue[]> {
    const out: Issue[] = [];
    const term = a.course.term;
    if (!a.title?.trim()) out.push({ step: 1, message: 'Give the assessment a title.' });
    if (!a.sections.length) out.push({ step: 1, message: 'Choose who gets this: at least one section or batch (required).' });
    if (!a.dueAt) out.push({ step: 1, message: 'Set a due date (required).' });
    else if (a.opensAt) {
      if (a.opensAt >= a.dueAt) out.push({ step: 1, message: 'The due date must be after the open date.' });
      const end = new Date(term.endsOn); end.setUTCHours(23, 59, 59, 999);
      if (a.opensAt < term.startsOn || a.dueAt > end) out.push({ step: 1, message: `Dates must fall inside the term (${term.startsOn.toISOString().slice(0, 10)} to ${term.endsOn.toISOString().slice(0, 10)}).` });
    }
    if (!a.deliverables.length) out.push({ step: 1, message: 'Add at least one thing for students to submit.' });
    if (a.mode === 'team') {
      if (!a.teamMax) out.push({ step: 1, message: 'No team size set: teams of 4.' });
      if (!a.teamLockAt) out.push({ step: 1, message: 'No team lock date: teams lock one day before the due date.' });
      else if (a.dueAt && a.teamLockAt >= a.dueAt) out.push({ step: 1, message: 'Teams must lock before the due date.' });
    }
    if (!a.criteria.length) out.push({ step: 2, message: 'Add the rubric.' });
    else {
      const total = a.criteria.reduce((s, c) => s + c.marks, 0);
      if (total < 1 || total > 100) out.push({ step: 2, message: `Rubric marks add up to ${total}. The total must be between 1 and 100.` }); // any total, e.g. 10 or 25 (4 Dec 2026)
      const cos = new Map((await this.db.courseOutcome.findMany({ where: { courseId: a.courseId } })).map((c) => [c.id, c]));
      // Pilot (2 Dec 2026): course outcomes are optional. Required only when the course has approved outcomes.
      const useCos = OUTCOMES_ENABLED && [...cos.values()].some((c) => c.status === 'approved'); // CO/PO hidden in the pilot (8 Dec 2026)
      for (const c of useCos ? a.criteria : []) {
        const co = c.courseOutcomeId ? cos.get(c.courseOutcomeId) : null;
        if (!co) out.push({ step: 2, message: `“${c.name}” needs a course outcome.` });
        else if (co.status !== 'approved') out.push({ step: 2, message: `${co.code} is waiting for the programme admin to approve it.` });
      }
    }
    // The AI marks against the rubric, its course outcomes and the documents faculty upload (no separate interview, 4 Dec 2026).
    const u = (a.understanding ?? {}) as { guidelines?: string; syllabus?: string };
    if (!u.guidelines?.trim() && !u.syllabus?.trim()) out.push({ step: 0, message: 'Upload the project guidelines or the syllabus. The AI marks every project against them and your rubric.' });
    return out;
  }
}
