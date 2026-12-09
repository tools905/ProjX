'use client';
import { useApi } from './hooks';

/** One assessment as GET /v1/student/assessments returns it. */
export interface StudentItem {
  id: string; title: string; kind: string; course: string; mode: string; opensAt: string | null; dueAt: string | null;
  status: 'not_started' | 'in_progress' | 'submitted'; next: string; team: string | null; complete: number; submittedAt: string | null;
  receipt: string | null; late: boolean; step: number; viva: null | { status: 'not_submitted' | 'pending' | 'open' | 'in_progress' | 'done' | 'missed'; closesAt: string | null }; evaluation: { state: string; pct: number; position?: number; startsAt?: string | null } | null;
}
/** One row of GET /v1/student/grades. Marks only once faculty publish. */
export interface StudentGrade { id: string; title: string; kind: string; course: string; published: boolean; submittedAt: string | null; final: number | null; max: number | null; updating: boolean }

/** Asks the student for something even after a hand-in. */
const ACT = ['Update needed', 'Upload again', 'Replacing: submit again'];

/** Splits the student's work into To do / Being evaluated / Results out (the Home tabs and tiles). */
export function useStudentWork() {
  const list = useApi<{ items: StudentItem[] }>('/v1/student/assessments');
  const grades = useApi<{ items: StudentGrade[] }>('/v1/student/grades');
  const items = list.data?.items ?? [];
  const results = (grades.data?.items ?? []).filter((g) => g.published && g.final != null);
  const resultIds = new Set(results.map((g) => g.id));
  const handedIn = (a: StudentItem) => !!a.receipt && !ACT.includes(a.next);
  const todo = items.filter((a) => !handedIn(a));
  const todoIds = new Set(todo.map((a) => a.id));
  const waiting = items.filter((a) => !todoIds.has(a.id) && !resultIds.has(a.id));
  const done = items.filter((a) => !todoIds.has(a.id) && resultIds.has(a.id));
  return { list, grades, items, todo, waiting, done, results, gradeOf: (id: string) => results.find((g) => g.id === id) ?? null };
}

export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '—');
export const daysLeft = (iso: string | null) => {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Past due';
  const d = Math.floor(ms / 864e5);
  return d >= 1 ? `${d} day${d > 1 ? 's' : ''} left` : `${Math.max(1, Math.floor(ms / 36e5))} h left`;
};
