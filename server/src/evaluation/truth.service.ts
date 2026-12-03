import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { DB, type Db } from '../common/db';

export interface Guide { excellent?: string; average?: string; weak?: string; mustHave?: string; mistakes?: string; ignore?: string }
export interface Understanding { summary?: string; goals?: string; mustHave?: string; ignore?: string; notes?: string; /** full text of the faculty's guidelines document */ guidelines?: string; guidelinesFile?: string }
export interface TruthCriterion { id: string; name: string; description: string; marks: number; levels: { label: string; points: number; descriptor: string }[] | null; guide: Guide }
export interface Clarification { criterionId: string | null; text: string; fromGrievanceId: string; at: string }
export interface Truth {
  title: string; brief: string; mode: string; understanding: Understanding;
  deliverables: { label: string; kind: string; help: string; required: boolean }[];
  criteria: TruthCriterion[]; clarifications: Clarification[];
}

/**
 * The source of truth: everything faculty said about how to judge the project, frozen at publish.
 * Every evaluation reads one version of it and nothing else. Only upheld grievances add to it (as clarifications, new version).
 */
@Injectable()
export class TruthService {
  constructor(@Inject(DB) private db: Db) {}

  async build(assessmentId: string): Promise<Truth> {
    const a = await this.db.assessment.findUniqueOrThrow({ where: { id: assessmentId }, include: { criteria: { orderBy: { position: 'asc' } }, deliverables: { where: { removedAt: null }, orderBy: { position: 'asc' } } } });
    return {
      title: a.title, brief: a.brief, mode: a.mode, understanding: (a.understanding ?? {}) as Understanding,
      deliverables: a.deliverables.map((d) => ({ label: d.label, kind: d.kind, help: d.help, required: d.required })),
      criteria: a.criteria.map((c) => ({ id: c.id, name: c.name, description: c.description, marks: c.marks, levels: c.levels as TruthCriterion['levels'], guide: (c.guide ?? {}) as Guide })),
      clarifications: [],
    };
  }

  /** Freezes the current setup as a new version (v1 at publish). */
  async freeze(assessmentId: string, reason: string, userId: string | null) {
    const prev = await this.latest(assessmentId, false);
    const data = { ...(await this.build(assessmentId)), clarifications: prev?.data.clarifications ?? [] };
    return this.save(assessmentId, (prev?.version ?? 0) + 1, data, reason, userId);
  }

  /** The newest version. Older assessments published before the pilot get v1 frozen on first use. */
  async latest(assessmentId: string, create = true): Promise<{ version: number; data: Truth } | null> {
    const t = await this.db.sourceOfTruth.findFirst({ where: { assessmentId }, orderBy: { version: 'desc' } });
    if (t) return { version: t.version, data: t.data as unknown as Truth };
    return create ? this.freeze(assessmentId, 'Frozen on first evaluation', null) : null;
  }

  async get(assessmentId: string, version: number) {
    const t = await this.db.sourceOfTruth.findUniqueOrThrow({ where: { assessmentId_version: { assessmentId, version } } });
    return t.data as unknown as Truth;
  }

  /** An upheld grievance's ruling becomes part of the standard for every later evaluation. */
  async clarify(assessmentId: string, c: Omit<Clarification, 'at'>, userId: string) {
    const prev = (await this.latest(assessmentId))!;
    const data: Truth = { ...prev.data, clarifications: [...prev.data.clarifications, { ...c, at: new Date().toISOString() }] };
    return this.save(assessmentId, prev.version + 1, data, 'Clarification from an upheld grievance', userId);
  }

  private async save(assessmentId: string, version: number, data: Truth, reason: string, userId: string | null) {
    await this.db.sourceOfTruth.create({ data: { assessmentId, version, data: data as unknown as Prisma.InputJsonValue, reason, createdBy: userId } });
    return { version, data };
  }
}
