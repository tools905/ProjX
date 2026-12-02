import { z } from 'zod';

const t = (max = 1500) => z.string().trim().max(max).optional();
/** How faculty judge one criterion (the per-criterion part of the source of truth). */
export const guideSchema = z.object({ excellent: t(), average: t(), weak: t(), mustHave: t(), mistakes: t(), ignore: t() });
export type GuideInput = z.infer<typeof guideSchema>;
export const GUIDE_QUESTIONS: { key: keyof GuideInput; label: string; hint: string }[] = [
  { key: 'excellent', label: 'What does an excellent answer look like?', hint: 'The things that earn full marks.' },
  { key: 'average', label: 'What does an average answer look like?', hint: 'Acceptable, but not more.' },
  { key: 'weak', label: 'What does a weak answer look like?', hint: 'What earns few or no marks.' },
  { key: 'mustHave', label: 'Must-haves', hint: 'Things that must be present to score at all.' },
  { key: 'mistakes', label: 'Common mistakes to look for', hint: 'What students often get wrong.' },
  { key: 'ignore', label: 'What should the AI ignore?', hint: 'e.g. formatting, length, choice of tools.' },
];
/** The faculty's overall understanding of the project. `summary` is required to publish. */
export const understandingSchema = z.object({
  summary: t(3000), goals: t(), mustHave: t(), ignore: t(), notes: t(3000),
});
export const UNDERSTANDING_QUESTIONS: { key: keyof z.infer<typeof understandingSchema>; label: string; hint: string }[] = [
  { key: 'summary', label: 'In your words, what is this project about?', hint: 'A few sentences. The AI reads every project against this.' },
  { key: 'goals', label: 'What should a student be able to show by the end?', hint: 'The skills or outcomes you are testing.' },
  { key: 'mustHave', label: 'What must every good submission include?', hint: '' },
  { key: 'ignore', label: 'What should never affect the mark?', hint: 'e.g. English fluency, design polish, project size.' },
  { key: 'notes', label: 'Anything else the examiner should know?', hint: 'Your agenda, context from class, known pitfalls.' },
];
export const judgingPutSchema = z.object({
  understanding: understandingSchema,
  guides: z.array(z.object({ criterionId: z.string().uuid(), guide: guideSchema })).max(12),
  similarityThreshold: z.number().int().min(10).max(100),
  similarityPenaltyPct: z.number().int().min(0).max(100),
});
