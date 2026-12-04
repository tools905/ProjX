import { z } from 'zod';

export const ASSESSMENT_KINDS = ['capstone', 'code', 'report'] as const;

/** Rubric template (F-PROG-06): criteria marks total 10 (BR-05). CO mapping happens per course in M2. */
export const criterionSchema = z.object({
  name: z.string().trim().min(1, 'Name the criterion.').max(80),
  marks: z.number().min(0.5).max(100),
  description: z.string().trim().max(240).default(''),
});
export const templateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).default(''),
  kind: z.enum(ASSESSMENT_KINDS),
  criteria: z.array(criterionSchema).min(1).max(12)
    .refine((c) => Math.abs(c.reduce((s, x) => s + x.marks, 0) - 10) < 1e-9, 'Marks must add up to 10.'),
  published: z.boolean().default(false),
});
export type RubricTemplateInput = z.infer<typeof templateSchema>;

export const outcomeInputSchema = z.object({
  kind: z.enum(['PO', 'PSO']),
  code: z.string().trim().regex(/^(PO|PSO)\d{1,2}$/, 'Use a code like PO3 or PSO1.'),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
});
export const outcomesPutSchema = z.object({ outcomes: z.array(outcomeInputSchema).min(1).max(30) })
  .refine((v) => new Set(v.outcomes.map((o) => o.code)).size === v.outcomes.length, 'Each code must be unique.');

export const BLOOM_LEVELS = ['Remember', 'Understand', 'Apply', 'Analyse', 'Evaluate', 'Create'] as const;

export const termSchema = z.object({
  name: z.string().trim().min(2).max(60),
  startsOn: z.string().date(),
  endsOn: z.string().date(),
  gradingDueOn: z.string().date().nullable().optional(),
}).refine((t) => t.startsOn < t.endsOn, { message: 'The term must end after it starts.', path: ['endsOn'] })
  .refine((t) => !t.gradingDueOn || (t.gradingDueOn >= t.startsOn && t.gradingDueOn <= t.endsOn), { message: 'Grading due date must fall inside the term.', path: ['gradingDueOn'] });

export const courseSchema = z.object({
  code: z.string().trim().regex(/^[A-Z]{2,4}\d{3,4}$/, 'Use a course code like CS4101.'),
  name: z.string().trim().min(2).max(80),
  credits: z.number().int().min(1).max(10).default(4),
  sections: z.array(z.string().trim().min(1).max(40)).min(1, 'Add at least one section.').max(10),
});
/** What faculty may change on their own course (F-PROG-12). Code and sections stay with the programme admin. */
export const facultyCourseSchema = z.object({
  name: z.string().trim().min(2).max(80),
  credits: z.number().int().min(1).max(10),
});
/** Permanent delete: the faculty member types the course code to confirm. */
export const courseDeleteSchema = z.object({ confirm: z.string().trim().min(1, 'Type the course code to confirm.') });
export const courseFilterSchema = z.object({ courseId: z.string().uuid().optional() });

export const courseStaffSchema = z.object({
  staff: z.array(z.object({ userId: z.string().uuid(), isOwner: z.boolean() })).max(10)
    .refine((s) => s.filter((x) => x.isOwner).length <= 1, 'Only one owner per course.'),
});

export const inviteSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email.'),
  role: z.enum(['faculty', 'programme_admin']),
  note: z.string().trim().max(240).optional(),
});

export const studentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email.'),
  rollNo: z.string().trim().min(3).max(20),
  batch: z.string().min(1),
});
export const studentEditSchema = studentSchema.omit({ batch: true, email: true });

export const IMPORT_FIELDS = {
  students: [
    { key: 'name', label: 'Name', required: true },
    { key: 'email', label: 'Email', required: true },
    { key: 'rollNo', label: 'Roll number', required: true },
    { key: 'section', label: 'Section', required: false },
  ],
  staff: [
    { key: 'name', label: 'Name', required: true },
    { key: 'email', label: 'Email', required: true },
    { key: 'role', label: 'Role', required: false },
  ],
} as const;
export type ImportKindKey = keyof typeof IMPORT_FIELDS;
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // BR-49
export const MAX_IMPORT_ROWS = 10_000;

export const coPutSchema = z.object({
  cos: z.array(z.object({
    code: z.string().trim().regex(/^CO\d{1,2}$/, 'Use a code like CO1.'),
    statement: z.string().trim().min(5, 'Write the outcome statement.').max(240),
    bloomLevel: z.enum(BLOOM_LEVELS).nullable().optional(),
    /** PO id → weightage (%) of this CO that goes to that PO. A mapped CO's weightages add up to 100 (4 Dec 2026: weightages replace the 1–3 strength). */
    links: z.record(z.string().uuid(), z.number().int().min(1).max(100)),
  })).min(1).max(12),
}).refine((v) => new Set(v.cos.map((c) => c.code)).size === v.cos.length, 'Each CO code must be unique.')
  .superRefine((v, ctx) => v.cos.forEach((c, i) => {
    const sum = Object.values(c.links).reduce((n, x) => n + x, 0);
    if (sum && sum !== 100) ctx.addIssue({ code: 'custom', path: ['cos', i, 'links'], message: `${c.code}: PO weightages add up to ${sum}%. They must add up to 100%.` });
  }));
export type CoPut = z.infer<typeof coPutSchema>;
