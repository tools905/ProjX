'use client';
import Link from 'next/link';
import { STUDENT_STATUS_LABEL } from '@projx/shared';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading } from '@/components/ui';
import { countdown } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Item { id: string; title: string; course: string; mode: string; opensAt: string | null; dueAt: string | null; status: keyof typeof STUDENT_STATUS_LABEL }

/** Student landing: My assessments. */
export default function StudentHome() { return <RoleGate role="student"><Mine /></RoleGate>; }

function Mine() {
  const { data, error, loading, reload } = useApi<{ items: Item[] }>('/v1/student/assessments');
  return (
    <main className="wrap">
      <div className="head"><div><h1>My assessments</h1><p className="sub">What is due, and what to do next.</p></div></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !data.items.length && <div className="card" data-testid="nothing-assigned"><b>Nothing assigned yet</b><p className="sub">When your faculty publish an assessment, it shows up here and you get an email.</p></div>}
      <div className="grid g2">
        {data?.items.map((a) => {
          const soon = a.dueAt && new Date(a.dueAt).getTime() - Date.now() < 3 * 864e5;
          return (
            <Link key={a.id} href={`/student/assessments/${a.id}`} className="card hcard srow" data-testid="assessment-card">
              <div className="ch"><span className="eye">{a.course}</span><span className="pill n">{STUDENT_STATUS_LABEL[a.status]}</span></div>
              <h2>{a.title}</h2>
              <div className="ch"><span className="ms">{a.mode === 'team' ? 'Team work' : 'Individual'} · due {a.dueAt ? new Date(a.dueAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                <span className={`pill ${soon ? 'a' : 'b'}`}>{countdown(a.dueAt)}</span></div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
