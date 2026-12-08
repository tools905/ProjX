'use client';
import { OUTCOMES_ENABLED } from '@projx/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { CoursesTab, OutcomesPanel, StudentsPanel, useManagedCourses } from '@/components/faculty-settings';
import { Icon } from '@/components/icons';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading } from '@/components/ui';

const TABS = [['courses', 'Courses', 'cap'], ['outcomes', 'Course outcomes', 'target'], ['students', 'Students', 'people']] as const;
type Tab = (typeof TABS)[number][0];

/** Faculty settings (F-PROG-12): their courses (edit, archive, delete), each course's outcomes, and its students. */
export default function FacultySettingsPage() { return <RoleGate role="faculty"><Settings /></RoleGate>; }

function Settings() {
  const router = useRouter();
  const params = useSearchParams();
  const t = params.get('tab');
  const tab: Tab = (t === 'outcomes' && OUTCOMES_ENABLED) || t === 'students' ? t : 'courses';
  const courses = useManagedCourses();
  const active = (courses.data?.items ?? []).filter((c) => !c.archivedAt);
  const picked = active.find((c) => c.id === params.get('course')) ?? active[0] ?? null;
  const go = (next: Tab, course?: string | null) => {
    const q = new URLSearchParams({ tab: next });
    const id = course ?? picked?.id;
    if (id && next !== 'courses') q.set('course', id);
    router.replace(`/faculty/settings?${q}`, { scroll: false });
  };
  return (
    <main className="wrap">
      <div className="xhero rise"><div><h1>Settings</h1><p className="sub">Manage your courses, course outcomes, and student access.</p></div></div>
      <nav className="xptabs rise" aria-label="Settings sections" style={{ animationDelay: '40ms' }}>
        {TABS.filter(([k]) => OUTCOMES_ENABLED || k !== 'outcomes').map(([k, l, ic]) => <a key={k} href={`?tab=${k}`} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(k); }}><Icon n={ic} s={18} />{l}</a>)}
      </nav>
      <div className="xrule" aria-hidden />
      {tab === 'courses' && <CoursesTab courses={courses} go={(k, id) => go(k, id)} />}
      {tab !== 'courses' && (
        courses.loading && !courses.data ? <Loading /> : courses.error ? <ErrorCard error={courses.error} retry={courses.reload} /> : !picked ? (
          <div className="card"><b>No active courses</b><p className="sub">Your programme office assigns courses to you. Archived courses can be restored under Courses.</p></div>
        ) : (
          <>
            <label className="bdd" style={{ maxWidth: 360 }}><span>Course</span>
              <select className="in" aria-label="Course" value={picked.id} onChange={(e) => go(tab, e.target.value)} data-testid="settings-course-picker">
                {active.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
              </select>
            </label>
            {tab === 'outcomes' && <OutcomesPanel course={picked} />}
            {tab === 'students' && <StudentsPanel course={picked} all={active} reload={courses.reload} />}
          </>
        )
      )}
    </main>
  );
}
