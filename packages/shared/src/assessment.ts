import { z } from 'zod';
import { ASSESSMENT_KINDS } from './setup';

/** Types of question faculty can ask for. The first four existed before F-VIVA-05; the rest were added with it. */
export const VIVA_FOCUS = ['own_part', 'design', 'testing', 'sources', 'concepts', 'implementation', 'limitations'] as const;
export type VivaFocus = (typeof VIVA_FOCUS)[number];
export const VIVA_FOCUS_LABEL: Record<VivaFocus, string> = {
  own_part: 'The student’s own part', design: 'Design choices', testing: 'Testing and results', sources: 'Sources and AI tools used',
  concepts: 'Underlying concepts', implementation: 'How it works (implementation)', limitations: 'Limitations and next steps',
};
export const VIVA_DIFFICULTY = ['basic', 'standard', 'probing'] as const;
export const VIVA_DIFFICULTY_LABEL: Record<(typeof VIVA_DIFFICULTY)[number], string> = {
  basic: 'Basic: can they explain what they built', standard: 'Standard: what and why', probing: 'Probing: trade-offs, edge cases, alternatives',
};
export const TEAM_OWN_PART_PCT = 70; // fixed 70/30 split for teams (decision 2 Dec 2026)

export const vivaSchema = z.object({
  lengthMin: z.union([z.literal(5), z.literal(6), z.literal(8)]),
  questions: z.union([z.literal(4), z.literal(6), z.literal(8)]),
  focus: z.array(z.enum(VIVA_FOCUS)).min(1, 'Pick at least one focus.'),
  /** Faculty's own question types, typed in next to the checkboxes (e.g. "Ethics and data privacy"). */
  customFocus: z.array(z.string().trim().min(2).max(80)).max(5).optional(),
  requireCamera: z.boolean(),
  /** Questions the faculty wrote (from their document or typed); the AI viva asks from these first. */
  bank: z.array(z.string().trim().min(3).max(300)).max(20).optional(),
  /** AI viva on for this assessment (pilot, 6 Dec 2026). Opens as soon as a submission arrives; one attempt. */
  enabled: z.boolean().optional(),
  /** How long the viva stays open after the submission, in hours (faculty setting). */
  windowHours: z.union([z.literal(6), z.literal(12), z.literal(24), z.literal(48), z.literal(72)]).optional(),
  /** Share of each student's overall mark that comes from the viva (the project gives the rest). */
  weightPct: z.number().int().min(5).max(50).optional(),
  /** Teams: ask each member about the parts they built and the whole project, or the whole project only. */
  teamFocus: z.enum(['own_and_project', 'project']).optional(),
  /** F-VIVA-05: ask about what the AI evaluation found unclear, thin or unsupported in this submission. Never reveals marks. */
  clarify: z.boolean().optional(),
  /** F-VIVA-05: how hard the questions are. */
  difficulty: z.enum(VIVA_DIFFICULTY).optional(),
  /** F-VIVA-05: follow-up questions the examiner may ask after a vague answer (per question). */
  followUps: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  /** F-VIVA-05: the faculty's own guidance for the examiner, e.g. "focus on the retrieval step; keep the English simple". */
  instructions: z.string().trim().max(1000).optional(),
});
export type VivaConfig = z.infer<typeof vivaSchema>;
export const DEFAULT_VIVA: VivaConfig = { lengthMin: 8, questions: 6, focus: ['own_part', 'design', 'testing'], requireCamera: true, enabled: false, weightPct: 20, teamFocus: 'own_and_project', windowHours: 24, clarify: true, difficulty: 'standard', followUps: 1 };

/** Viva window (decision 6 Dec 2026; F-VIVA-05, 9 Dec 2026): opens as soon as the AI evaluation of the submission is finished and stays open `windowHours` (default 24). A resubmission restarts it. */
export const VIVA_WINDOW_HOURS = [6, 12, 24, 48, 72] as const;
export type VivaStatus = 'scheduled' | 'open' | 'in_progress' | 'done' | 'missed' | 'superseded';
export interface VivaTurn { role: 'ai' | 'student'; text: string; at: string }
/** A student's overall mark: the project's % and the viva's % mixed by the viva weight. Null parts are left out. */
export function overallPct(projectPct: number | null, vivaOutOf10: number | null, vivaWeightPct: number): number | null {
  if (projectPct == null) return null;
  if (vivaOutOf10 == null) return Math.round(projectPct * 10) / 10;
  const w = vivaWeightPct / 100;
  return Math.round((projectPct * (1 - w) + vivaOutOf10 * 10 * w) * 10) / 10;
}

export const latePolicySchema = z.object({ allowed: z.boolean(), graceDays: z.number().int().min(0).max(14), penaltyPctPerDay: z.number().min(0).max(100) });

const iso = z.string().datetime({ offset: true }).nullable();
/** Step 1 (Basics). All optional so the draft can autosave part-way. */
export const assessmentBasicsSchema = z.object({
  title: z.string().trim().min(3, 'Give it a title.').max(120),
  kind: z.enum(ASSESSMENT_KINDS),
  mode: z.enum(['individual', 'team']),
  teamMin: z.number().int().min(1, 'Teams need at least 1 member.').max(8, 'Teams can have at most 8 members.').nullable(),
  teamMax: z.number().int().min(1, 'Teams need at least 1 member.').max(8, 'Teams can have at most 8 members.').nullable(),
  teamLockAt: iso,
  opensAt: iso,
  dueAt: iso,
  latePolicy: latePolicySchema.nullable(),
  brief: z.string().max(5000),
  weightPct: z.number().int().min(1).max(100).nullable(),
  sectionIds: z.array(z.string().uuid()),
  crossSectionTeams: z.boolean(),
  autoNudges: z.boolean(),
}).partial().refine((v) => !v.teamMin || !v.teamMax || v.teamMin <= v.teamMax, { message: 'Smallest team size must not exceed the largest.', path: ['teamMin'] });
export type AssessmentBasics = z.infer<typeof assessmentBasicsSchema>;

export const levelSchema = z.object({ label: z.string().trim().min(1).max(40), points: z.number().min(0).max(100), descriptor: z.string().trim().max(240).default('') });
/**
 * Weightage-based rubric (F-RUB-01, 4 Dec 2026): faculty set the total marks and a weightage (%) per criterion,
 * each tied to a course outcome. The weightages add up to 100; each criterion's marks = total × weightage.
 */
export const rubricCriterionSchema = z.object({
  name: z.string().trim().min(1, 'Name every criterion.').max(80),
  description: z.string().trim().max(240).default(''),
  weightPct: z.number().min(0.5, 'Give every criterion a weightage.').max(100),
  courseOutcomeId: z.string().uuid().nullable(),
  levels: z.array(levelSchema).max(6).nullable().default(null),
});
export const rubricPutSchema = z.object({
  totalMarks: z.number().min(1, 'Total marks must be at least 1.').max(100, 'Total marks can be at most 100.'),
  criteria: z.array(rubricCriterionSchema).min(1).max(12),
  reason: z.string().trim().max(500).optional(),
}).refine((v) => Math.abs(v.criteria.reduce((n, c) => n + c.weightPct, 0) - 100) < 0.05, { message: 'Weightages must add up to 100%.', path: ['criteria'] });
/** Marks for one criterion from its weightage, to 2 decimals. */
export const marksFor = (totalMarks: number, weightPct: number) => Math.round(totalMarks * weightPct) / 100;
export type RubricCriterionInput = z.infer<typeof rubricCriterionSchema>;

export const STUDENT_STATUS_LABEL = { not_started: 'Not started', in_progress: 'In progress', submitted: 'Submitted', viva_ready: 'Viva ready', viva_done: 'Viva done', graded: 'Graded' } as const;

/**
 * Picks the course outcome each rubric criterion assesses when faculty haven't (4 Dec 2026): the CO whose statement
 * shares the most words with the criterion's name and description; criteria with no overlap are spread over the COs
 * that are used least. Criteria that already have a CO keep it.
 */
export function autoOutcomes<C extends { name: string; description?: string; courseOutcomeId: string | null }>(criteria: C[], cos: { id: string; code: string; statement: string }[]): C[] {
  if (!cos.length) return criteria;
  const words = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 3).map((w) => w.replace(/(ing|ion|ions|ed|es|s)$/, '')));
  const used = new Map(cos.map((c) => [c.id, criteria.filter((x) => x.courseOutcomeId === c.id).length]));
  return criteria.map((c) => {
    if (c.courseOutcomeId && used.has(c.courseOutcomeId)) return c;
    const mine = words(`${c.name} ${c.description ?? ''}`);
    const scored = cos.map((o) => ({ o, n: [...words(o.statement)].filter((w) => mine.has(w)).length }));
    const best = Math.max(...scored.map((x) => x.n));
    const pool = best > 0 ? scored.filter((x) => x.n === best).map((x) => x.o) : cos;
    const pick = [...pool].sort((x, y) => used.get(x.id)! - used.get(y.id)!)[0]!;
    used.set(pick.id, used.get(pick.id)! + 1);
    return { ...c, courseOutcomeId: pick.id };
  });
}

/**
 * F-VIVA-05: takes numbers that look like marks ("3/5", "4 out of 10", "60%") out of evaluation text before it goes
 * into a viva prompt, so the examiner can never repeat a mark to a student before faculty publish.
 */
export function stripMarks(t: string): string {
  return t.replace(/\b\d+(\.\d+)?\s*(\/|out of)\s*\d+(\.\d+)?\b/gi, '').replace(/\b\d+(\.\d+)?\s*%/g, '').replace(/\s{2,}/g, ' ').trim();
}

/** F-VIVA-05: a generated viva question that mentions marks, scores or the evaluation is dropped. */
export const VIVA_QUESTION_LEAK = /\b(marks?|scor(e|ed|es|ing)|grade[ds]?|evaluat(ion|or|ed)|marker|rubric)\b|\d+\s*\/\s*\d+/i;

/** F-VIVA-06: the India-time calendar day (YYYY-MM-DD) and when the next one starts. The dummy viva is once per day. */
export function istDay(now = new Date()): { day: string; nextAt: Date } {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const nextAt = new Date(`${day}T00:00:00+05:30`); nextAt.setUTCDate(nextAt.getUTCDate() + 1);
  return { day, nextAt };
}
