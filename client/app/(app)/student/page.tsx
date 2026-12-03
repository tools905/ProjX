'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { STUDENT_STATUS_LABEL } from '@projx/shared';
import { Journey } from '@/components/journey';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading } from '@/components/ui';
import { countdown } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Item { id: string; title: string; course: string; mode: string; opensAt: string | null; dueAt: string | null; status: keyof typeof STUDENT_STATUS_LABEL; next: string; team: string | null; receipt: string | null; late: boolean; step: number; evaluation: { state: string; pct: number } | null }

/** Student landing: Live projects. */
export default function StudentHome() { return <RoleGate role="student"><Mine /></RoleGate>; }

function Mine() {
  const { data, error, loading, reload } = useApi<{ items: Item[] }>('/v1/student/assessments');
  const evaluating = !!data?.items.some((i) => i.evaluation && (i.evaluation.state === 'waiting' || i.evaluation.state === 'running'));
  useEffect(() => { if (!evaluating) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [evaluating, reload]);
  return (
    <main className="wrap">
      <div className="head"><div><h1>Live projects</h1><p className="sub">What is due, and what to do next.</p></div></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !data.items.length && <div className="card" data-testid="nothing-assigned"><b>Nothing assigned yet</b><p className="sub">When your faculty publish an assessment, it shows up here and you get an email.</p></div>}
      <div className="grid g2">
        {data?.items.map((a) => {
          const soon = a.dueAt && new Date(a.dueAt).getTime() - Date.now() < 3 * 864e5;
          return (
            <Link key={a.id} href={`/student/assessments/${a.id}`} className="card hcard srow" data-testid="assessment-card">
              <div className="ch"><span className="eye">{a.course}</span><span className={`pill ${a.status === 'submitted' ? 'g' : 'n'}`}>{STUDENT_STATUS_LABEL[a.status]}</span></div>
              <h2>{a.title}</h2>
              <Journey team={a.mode === 'team'} at={a.step} />
              {a.receipt && a.status === 'submitted' && a.evaluation
                ? <div data-testid="next">
                    <b className="t-g">Submitted{a.late ? ' late' : ''} · receipt {a.receipt}</b>
                    <div className="ms" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                      <span style={{ flex: 1 }}>{a.next === 'Results are out' ? 'Results are out: open Grades' : a.next}</span>
                      {a.evaluation.state !== 'done' && a.next !== 'Results are out' && <progress max={100} value={a.evaluation.pct} aria-label="AI evaluation progress" style={{ width: 90 }} />}
                    </div>
                  </div>
                : <b data-testid="next">{a.next === 'Submitted' ? `Submitted${a.late ? ' late' : ''} · receipt ${a.receipt}` : `Next: ${a.next}`}</b>}
              <div className="ch"><span className="ms">{a.mode === 'team' ? (a.team ? a.team : 'Team work') : 'Individual'} · due {a.dueAt ? new Date(a.dueAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                <span className={`pill ${soon ? 'a' : 'b'}`}>{countdown(a.dueAt)}</span></div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
