'use client';
import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { COURSE_KEY, useCourse, type FacultyCourse } from '@/lib/faculty';
import { useApi } from '@/lib/hooks';

/** Pages that follow the switcher. Other faculty pages (one assessment, settings) show their own course. */
export const COURSE_PAGES = ['/faculty', '/faculty/assessments', '/faculty/reports'];

/**
 * Top-bar course dropdown for faculty (F-RPT-06): "All courses" or one course. Dashboard, Assessments and Reports
 * follow it through `?course=`. The last choice is remembered and put back when you move between those pages.
 */
export function CourseSwitcher() {
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [course, setCourse] = useCourse();
  const { data } = useApi<{ items: FacultyCourse[] }>('/v1/faculty/courses');
  const items = data?.items;

  // Put back the remembered course when a page is opened without one; drop it if it is no longer yours (archived/deleted).
  useEffect(() => {
    if (!items) return;
    let saved = '';
    try { saved = localStorage.getItem(COURSE_KEY) ?? ''; } catch { /* private mode */ }
    if (course && !items.some((c) => c.id === course)) { setCourse(null); return; }
    if (!course && saved) {
      if (!items.some((c) => c.id === saved)) { try { localStorage.removeItem(COURSE_KEY); } catch { /* */ } return; }
      const q = new URLSearchParams(params.toString()); q.set('course', saved);
      router.replace(`${path}?${q}`, { scroll: false });
    }
  }, [items, path]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!items || items.length < 1) return null;
  return (
    <label className="bdd inline cswitch"><span>Course</span>
      <select aria-label="Switch course" value={course ?? ''} onChange={(e) => setCourse(e.target.value || null)} data-testid="course-switcher">
        <option value="">All courses ({items.length})</option>
        {items.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
      </select>
    </label>
  );
}
