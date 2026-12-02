'use client';
import Link from 'next/link';
import { use } from 'react';
import { STUDENT_STATUS_LABEL } from '@projx/shared';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { countdown } from '@/lib/format';

interface Brief {
  id: string; title: string; mode: 'individual' | 'team'; brief: string; weightPct: number | null; course: { code: string; name: string; faculty: string | null };
  opensAt: string | null; dueAt: string | null; teamLockAt: string | null; team: { min: number; max: number } | null; late: string;
  rubric: { name: string; description: string; marks: number; co: { code: string; statement: string } | null; levels: { label: string; points: number; descriptor: string }[] | null }[];
  viva: { lengthMin: number; questions: number; focus: string[]; requireCamera: boolean; ownPartPct: number | null }; status: keyof typeof STUDENT_STATUS_LABEL;
}
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

/** Assessment brief for students (journey step 2). Submit arrives in M3. */
export default function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="student"><Brief id={id} /></RoleGate>;
}

function Brief({ id }: { id: string }) {
  const { data: b, error, loading, reload } = useApi<Brief>(`/v1/student/assessments/${id}`);
  if (loading && !b) return <main className="wrap"><Loading /></main>;
  if (error || !b) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  return (
    <main className="wrap">
      <Link className="back" href="/student">← My assessments</Link>
      <section className="card phero">
        <div className="ch"><span className="eye">{b.course.code} {b.course.name}{b.course.faculty ? ` · ${b.course.faculty}` : ''}</span><span className="pill n">{STUDENT_STATUS_LABEL[b.status]}</span></div>
        <h1 style={{ marginTop: 6 }}>{b.title}</h1>
        <div className="facts">
          <div><span>Due</span><b>{when(b.dueAt)}</b></div>
          <div><span>Time left</span><b>{countdown(b.dueAt)}</b></div>
          <div><span>Work</span><b>{b.mode === 'team' ? `Team of ${b.team?.min} to ${b.team?.max}` : 'Individual'}</b></div>
          <div><span>Viva</span><b>{b.viva.lengthMin} min, {b.viva.questions} questions</b></div>
          <div><span>Weight</span><b>{b.weightPct ? `${b.weightPct}% of final grade` : '—'}</b></div>
          <div><span>Opens</span><b>{when(b.opensAt)}</b></div>
        </div>
        <div className="acts" style={{ justifyContent: 'flex-start', marginTop: 16 }}><button className="btn p" disabled title="Submitting opens with the next release">{b.mode === 'team' ? 'Form a team' : 'Submit work'}</button><span className="ms" style={{ alignSelf: 'center' }}>Submitting opens soon.</span></div>
      </section>
      <div className="split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="card"><h2>What to do</h2><p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{b.brief || 'Your faculty has not added a brief yet.'}</p></section>
          <section className="card" style={{ padding: 0 }}>
            <div className="cardhead"><h2>How you will be marked</h2><span className="ms">Out of 10</span></div>
            <table className="tbl"><tbody>
              {b.rubric.map((c, i) => (
                <tr key={i} data-testid="rubric-row"><td><b>{c.name}</b>{c.description && <div className="ms">{c.description}</div>}{c.co && <div className="ms">{c.co.code}: {c.co.statement}</div>}
                  {c.levels?.length ? <div className="ms" style={{ marginTop: 4 }}>{c.levels.map((l) => `${l.label} ${l.points}`).join(' · ')}</div> : null}</td>
                  <td className="mono" style={{ textAlign: 'right', width: 60 }}><b>{c.marks}</b></td></tr>
              ))}
            </tbody></table>
          </section>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="card hcard"><h2>Deadlines</h2>
            <div className="trail"><div><i /><p style={{ margin: 0 }}><b>Opens</b><span>{when(b.opensAt)}</span></p></div>
              {b.teamLockAt && <div><i /><p style={{ margin: 0 }}><b>Teams lock</b><span>{when(b.teamLockAt)}</span></p></div>}
              <div><i className="o" /><p style={{ margin: 0 }}><b>Due</b><span>{when(b.dueAt)}</span></p></div></div>
            <p className="ms" style={{ margin: 0 }}>{b.late}</p>
          </section>
          <section className="card hcard"><h2>The viva</h2>
            <p style={{ margin: 0 }}>After you submit, you take a {b.viva.lengthMin}-minute voice viva with an AI examiner about your own work.</p>
            <ul className="rules">
              {b.viva.ownPartPct && <li>{b.viva.ownPartPct}% of questions are about the part you own.</li>}
              <li>It focuses on: {b.viva.focus.join(', ').toLowerCase()}.</li>
              {b.viva.requireCamera && <li>Your camera stays on, and we check it is you.</li>}
              <li>You can answer in any language your programme allows. Accent and grammar are never marked.</li>
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
