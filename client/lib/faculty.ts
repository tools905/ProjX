'use client';
import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { countdown } from './format';

/** One assessment's numbers, from GET /v1/faculty/overview (and /reports). */
export interface Batch {
  id: string; courseId: string; title: string; status: string; mode: string; course: string; dueAt: string | null; resultsPublishedAt: string | null; students: number; submitted: number; late: number;
  marking: number; marked: number; failed: number; check: number; copying: number; grievancesOpen: number; grievances: number; unreleased: number; max: number | null; avg: number | null; median: number | null; pass: number | null;
  scores: number; disagree: number;
}

/** A course the faculty member teaches, from GET /v1/faculty/courses. */
export interface FacultyCourse {
  id: string; code: string; name: string; credits: number; programme: string; term: string; isOwner: boolean;
  sections: { name: string; batch: string | null; students: number }[]; students: number;
  cos: { total: number; approved: number; pending: number }; assessments: { draft: number; published: number };
}

/** Where a project batch is in its life, in the order the dashboard shows it (F-RPT-06). */
export const STAGES = [
  ['draft', 'Draft', 'n'], ['open', 'Open', 'b'], ['marking', 'AI marking', 'b'],
  ['ready', 'Ready to publish', 'a'], ['grievances', 'Grievances', 'r'], ['published', 'Published', 'g'],
  ['closed', 'Closed', 'n'],
] as const;
export type StageKey = (typeof STAGES)[number][0];
export const isStage = (s: string | null): s is StageKey => STAGES.some(([k]) => k === s);

export function bucket(b: Batch): StageKey {
  if (b.status === 'draft') return 'draft';
  if (b.marking > 0) return 'marking';
  // Results already out (faculty may publish before the deadline): grievances and Published win over Open.
  const released = !!b.resultsPublishedAt && b.unreleased === 0;
  if (released && b.grievancesOpen) return 'grievances';
  if (released) return 'published';
  // No deadline yet: students can still submit, and AI marking only starts at a deadline.
  if (!b.dueAt || new Date(b.dueAt).getTime() > Date.now()) return 'open';
  // Past the deadline with nothing handed in: there is nothing for the AI to mark.
  if (!b.submitted && !b.marked) return 'closed';
  if (!b.resultsPublishedAt || b.unreleased > 0) return b.marked ? 'ready' : 'marking';
  if (b.grievancesOpen) return 'grievances';
  return 'published';
}

/** Where one assessment is, in a teacher's words, and the one thing to do next. */
export function stage(b: Batch): { pill: [string, string]; line: string; cta: [string, string, boolean] } {
  const base = `/faculty/assessments/${b.id}`;
  const subs = `${b.submitted}${b.mode === 'team' ? ' teams' : `/${b.students}`} submitted`;
  if (b.status === 'draft') return { pill: ['n', 'Draft'], line: 'Not visible to students yet', cta: ['Continue editing', base, false] };
  const due = b.dueAt ? new Date(b.dueAt).getTime() : null;
  if (b.marking > 0) return { pill: ['b', 'AI marking'], line: `${b.marked} of ${b.marked + b.marking} marked`, cta: ['Watch', `${base}/insights?tab=ai`, false] };
  if ((!due || due > Date.now()) && !(b.resultsPublishedAt && b.unreleased === 0)) {
    const ai = b.marked ? ` · ${b.marked} marked by AI${b.check ? `, ${b.check} to check` : ''}` : '';
    return { pill: ['b', 'Open'], line: `${subs} · ${b.dueAt ? `closes ${countdown(b.dueAt)}` : 'no due date set'}${ai}`, cta: b.check ? ['Review “Check”', `${base}/results`, true] : ['Track & nudge', `${base}/students`, false] };
  }
  if (!b.resultsPublishedAt || b.unreleased > 0) {
    if (!b.marked) return { pill: ['n', 'Closed'], line: `${subs} · nothing marked yet`, cta: ['Open', `${base}/insights?tab=ai`, false] };
    return { pill: ['a', 'Ready to publish'], line: `${b.marked} marked${b.check ? ` · ${b.check} to check` : ''}${b.avg != null ? ` · average ${b.avg}/${b.max}` : ''}`, cta: [b.check ? 'Review & publish' : 'Publish results', `${base}/results`, true] };
  }
  if (b.grievancesOpen) return { pill: ['r', `${b.grievancesOpen} grievance${b.grievancesOpen > 1 ? 's' : ''}`], line: `Published · average ${b.avg ?? '—'}/${b.max ?? '—'}`, cta: ['Answer', `${base}/results`, true] };
  return { pill: ['g', 'Published'], line: `Average ${b.avg ?? '—'}/${b.max ?? '—'}${b.pass != null ? ` · ${b.pass}% passed` : ''}`, cta: ['See results', `${base}/insights`, false] };
}

export const COURSE_KEY = 'projx.faculty.course';

/** Build a link that keeps the chosen course (`?course=`), plus any other query values. */
export function withCourse(path: string, course: string | null, extra: Record<string, string | null | undefined> = {}) {
  const q = new URLSearchParams();
  if (course) q.set('course', course);
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/**
 * The course chosen in the top-bar switcher. The URL (`?course=`) is the source of truth so links can be shared;
 * the switcher also remembers it between pages. `null` = all courses.
 */
export function useCourse(): [string | null, (id: string | null) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const course = params.get('course');
  const set = useCallback((id: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set('course', id); else q.delete('course');
    try { localStorage.setItem(COURSE_KEY, id ?? ''); } catch { /* private mode */ }
    const s = q.toString();
    router.replace(s ? `${path}?${s}` : path, { scroll: false });
  }, [params, path, router]);
  return [course, set];
}
