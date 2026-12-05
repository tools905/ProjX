import { z } from 'zod';

/** File types faculty can allow on a file item (F-SUB-02). Extension → label. */
export const FILE_TYPES = {
  pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel', zip: 'ZIP', code: 'Code files', image: 'Images',
} as const;
export type FileType = keyof typeof FILE_TYPES;
/** Extensions accepted for each file type. */
export const FILE_TYPE_EXT: Record<FileType, string[]> = {
  pdf: ['pdf'], docx: ['docx'], pptx: ['pptx'], xlsx: ['xlsx'], zip: ['zip'], image: ['png', 'jpg', 'jpeg'],
  code: ['py', 'js', 'ts', 'tsx', 'jsx', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rb', 'kt', 'swift', 'sql', 'ipynb', 'md', 'txt', 'json', 'html', 'css'],
};
/** A whole submission (all files together). Each file is still at most MAX_FILE_MB: Supabase's free plan refuses larger uploads. */
export const MAX_SUBMISSION_MB = 200;
export const MAX_FILE_MB = 50;

export const DELIVERABLE_KIND_LABEL = { file: 'File upload', repo: 'Code repository', url: 'Link', text: 'Written answer' } as const;

const fileConfig = z.object({
  types: z.array(z.enum(Object.keys(FILE_TYPES) as [FileType, ...FileType[]])).min(1, 'Allow at least one file type.'),
  /** largest single file (MB), at most MAX_FILE_MB */
  maxMb: z.number().int().min(1).max(MAX_SUBMISSION_MB),
  maxFiles: z.number().int().min(1).max(10),
});
const textConfig = z.object({ long: z.boolean(), maxWords: z.number().int().min(10).max(5000).nullable() });

const base = { id: z.string().uuid().optional(), label: z.string().trim().min(1, 'Name every item.').max(80), help: z.string().trim().max(240).default(''), required: z.boolean() };
export const deliverableSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('file'), config: fileConfig }),
  z.object({ ...base, kind: z.literal('repo'), config: z.object({}).default({}) }),
  z.object({ ...base, kind: z.literal('url'), config: z.object({}).default({}) }),
  z.object({ ...base, kind: z.literal('text'), config: textConfig }),
]);
export type DeliverableInput = z.infer<typeof deliverableSchema>;
export const deliverablesPutSchema = z.object({ items: z.array(deliverableSchema).min(1, 'Add at least one thing to submit.').max(12), reason: z.string().trim().max(500).optional() });

export const DEFAULT_DELIVERABLES: DeliverableInput[] = [
  { kind: 'file', label: 'Project files', help: 'One document (PDF, Word, PowerPoint) or a ZIP with everything: report, deck, screenshots, code.', required: true, config: { types: ['pdf', 'docx', 'pptx', 'xlsx', 'zip'], maxMb: 50, maxFiles: 5 } },
  { kind: 'repo', label: 'Code repository', help: 'A public GitHub repository, if you wrote code.', required: false, config: {} },
];

export const teamNameSchema = z.object({ name: z.string().trim().min(2, 'Give your team a name.').max(40) });
export const partsPutSchema = z.object({
  parts: z.array(z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(2, 'Name every part.').max(80), ownerId: z.string().uuid().nullable() })).max(20),
});
export const claimReviewSchema = z.discriminatedUnion('verdict', [
  z.object({ verdict: z.literal('confirm') }),
  z.object({ verdict: z.literal('dispute'), reason: z.string().trim().min(5, 'Say what is wrong with this claim.').max(500) }),
]);

/** Window for confirming or disputing claims after the due date (BR-11). */
export const CLAIM_WINDOW_H = 48;
/** Manual nudges to one student at most this often (decision 2 Dec 2026). */
export const NUDGE_COOLDOWN_H = 12;

/** Normalises a GitHub URL to owner/repo, or null. */
export function parseGithub(url: string): { owner: string; repo: string } | null {
  const m = url.trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?(?:[#?].*)?$/i);
  return m ? { owner: m[1]!, repo: m[2]! } : null;
}

/** Late status for a submit at `at` (BR-07). `blocked` = past the hard cutoff or late work not allowed. */
export function lateness(at: Date, dueAt: Date, policy: { allowed: boolean; graceDays: number; penaltyPctPerDay: number } | null) {
  const ms = at.getTime() - dueAt.getTime();
  if (ms <= 0) return { late: false, lateDays: 0, penaltyPct: 0, blocked: false };
  const lateDays = Math.ceil(ms / 864e5);
  const blocked = !policy || !policy.allowed || lateDays > policy.graceDays;
  return { late: true, lateDays, penaltyPct: Math.min(100, lateDays * (policy?.penaltyPctPerDay ?? 0)), blocked };
}

/**
 * Result of testing one submitted link (GitHub repository, n8n workflow/webhook, any URL). This is the contract
 * between the link engine (Person A: runs repos and workflows in a sandbox) and marking (the AI reads these and
 * says so in its rubric comments when a link failed). 5 Dec 2026.
 */
export interface LinkCheck {
  url: string;
  kind: 'github' | 'n8n' | 'link';
  /** passed: it ran / responded as expected · failed: it ran and broke, or returned an error · not_run: could not be tested */
  status: 'passed' | 'failed' | 'not_run';
  /** one line a faculty member can read, e.g. "Webhook answered 200 in 340 ms" or "Repository not found (404)" */
  detail: string;
  /** what the run printed or returned, trimmed (optional) */
  output?: string;
  ms: number;
  checkedAt: string;
}
export const LINK_STATUS_LABEL = { passed: 'Worked', failed: 'Failed', not_run: 'Not tested' } as const;
