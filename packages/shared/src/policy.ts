import { z } from 'zod';

export const VIVA_LANGUAGES = ['English', 'Hindi', 'Tamil', 'Telugu', 'Marathi', 'Bengali'] as const;

/** Programme policy (F-PROG-05, F-PROG-11). Defaults follow docs/rules/business-rules.md. */
export const policySchema = z.object({
  integrity: z.object({
    similarityAmberPct: z.number().int().min(0).max(100),   // BR-13: amber above
    similarityRedPct: z.number().int().min(0).max(100),     // red above
    authorshipAmberPct: z.number().int().min(0).max(100),   // amber below
    authorshipRedPct: z.number().int().min(0).max(100),     // red below
    citationFlagMin: z.number().int().min(1).max(20),       // BR-26: n+ unverified = amber
  }).refine((v) => v.similarityAmberPct < v.similarityRedPct, { message: 'Similarity amber must be below red.', path: ['similarityAmberPct'] })
    .refine((v) => v.authorshipAmberPct > v.authorshipRedPct, { message: 'Authorship amber must be above red.', path: ['authorshipAmberPct'] }),
  viva: z.object({
    minMinutes: z.number().int().min(3).max(20),
    maxMinutes: z.number().int().min(3).max(30),
    attempts: z.number().int().min(1).max(3),
    maxRetakes: z.number().int().min(0).max(3),             // BR-22
    practiceEnabled: z.boolean(),
    repeatsPerQuestion: z.number().int().min(0).max(3),     // BR-38
  }).refine((v) => v.minMinutes <= v.maxMinutes, { message: 'Minimum viva length must not exceed the maximum.', path: ['minMinutes'] }),
  late: z.object({
    allowed: z.boolean(),
    graceDays: z.number().int().min(0).max(14),
    penaltyPctPerDay: z.number().min(0).max(100),
  }),
  appeals: z.object({ windowDays: z.number().int().min(1).max(30) }), // BR-32
  visibility: z.object({
    showSimilarity: z.boolean(),
    showCitationFlags: z.boolean(),
    showPerCriterion: z.boolean(),
    showTranscript: z.boolean(),
  }),
  languages: z.object({
    enabled: z.array(z.enum(VIVA_LANGUAGES)).min(1).refine((l) => l.includes('English'), 'English is always on.'),
  }),
  accessibility: z.object({
    textOnlyAllowed: z.boolean(),
    extraTimePct: z.union([z.literal(25), z.literal(50), z.literal(100)]),
    approver: z.enum(['programme_admin', 'faculty']),
  }),
  privacy: z.object({
    recordingRetentionDays: z.number().int().min(1).max(365),        // BR-37, after appeal window
    integrityReportRetentionDays: z.number().int().min(30).max(730), // after grades published
    researchUseDefault: z.boolean(),
  }),
});
export type Policy = z.infer<typeof policySchema>;

export const DEFAULT_POLICY: Policy = {
  integrity: { similarityAmberPct: 20, similarityRedPct: 30, authorshipAmberPct: 80, authorshipRedPct: 65, citationFlagMin: 2 },
  viva: { minMinutes: 5, maxMinutes: 8, attempts: 1, maxRetakes: 1, practiceEnabled: true, repeatsPerQuestion: 1 },
  late: { allowed: true, graceDays: 3, penaltyPctPerDay: 10 },
  appeals: { windowDays: 7 },
  visibility: { showSimilarity: false, showCitationFlags: true, showPerCriterion: true, showTranscript: true },
  languages: { enabled: [...VIVA_LANGUAGES] },
  accessibility: { textOnlyAllowed: true, extraTimePct: 50, approver: 'programme_admin' },
  privacy: { recordingRetentionDays: 30, integrityReportRetentionDays: 180, researchUseDefault: false },
};
