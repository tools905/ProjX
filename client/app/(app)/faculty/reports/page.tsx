'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Bars } from '@/components/charts';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, errText, useToast } from '@/components/ui';
import { downloadFile } from '@/lib/download';
import { useApi } from '@/lib/hooks';
import type { Batch } from '../page';

interface R {
  batches: Batch[]; assessments: string[];
  students: { name: string; ids: string; marks: Record<string, number | null> }[];
  grievances: { id: string; assessment: string; who: string; criterion: string; text: string; state: string; ruling: string | null; at: string }[];
}
const tone = (p: number | null) => (p == null ? 'var(--ink3)' : p >= 70 ? 'var(--g)' : p >= 40 ? 'var(--a)' : 'var(--r)');

/** Faculty reports: batch performance, every student across assessments, grievance log. One Excel download. */
export default function ReportsPage() { return <RoleGate role="faculty"><Reports /></RoleGate>; }

function Reports() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi<R>('/v1/faculty/reports');
  const [tab, setTab] = useState<'batch' | 'students' | 'grievances'>('batch');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const students = useMemo(() => (data?.students ?? []).filter((s) => !q || `${s.name} ${s.ids}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const avgOf = (s: R['students'][number]) => { const v = Object.values(s.marks).filter((x): x is number => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  async function xlsx() { setBusy(true); try { await downloadFile('/v1/faculty/reports/export', 'projx-faculty-reports.xlsx'); } catch (e) { toast(errText(e)); } finally { setBusy(false); } }
  return (
    <main className="wrap">
      <div className="head rise"><div><h1>Reports</h1><p className="sub">How your batches and students are doing, across all your assessments this term.</p></div>
        <button className="btn p" disabled={busy || !data} onClick={xlsx} data-testid="download-reports">{busy ? 'Preparing…' : 'Download Excel'}</button></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && (
        <>
          <div className="tabs2" role="tablist">
            {([['batch', 'Batch performance'], ['students', `Students (${data.students.length})`], ['grievances', `Grievances (${data.grievances.length})`]] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>

          {tab === 'batch' && (
            <>
              {data.batches.some((b) => b.avg != null) && (
                <section className="card rise" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <h2>Average and pass rate by assessment</h2>
                  <div className="grid g2">
                    <Bars label="Average %" unit="%" max={100} data={data.batches.filter((b) => b.avg != null && b.max).map((b) => ({ label: b.title, value: Math.round((b.avg! / b.max!) * 100), hint: `average ${b.avg ?? '—'} / ${b.max ?? '—'}`, color: 'var(--g)' }))} />
                    <Bars label="Pass rate" unit="%" max={100} data={data.batches.filter((b) => b.avg != null && b.max).map((b) => ({ label: b.title, value: b.pass ?? 0, hint: 'at least 40% of the marks', color: 'var(--b)' }))} />
                  </div>
                  <div className="legend"><span><i style={{ background: 'var(--g)' }} />Average mark</span><span><i style={{ background: 'var(--b)' }} />Pass rate</span></div>
                </section>
              )}
              <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                <table className="tbl t2" data-testid="batch-table">
                  <thead><tr><th>Assessment</th><th>Submitted</th><th>Late</th><th>Marked</th><th>Average</th><th>Median</th><th>Pass</th><th>Check</th><th>Copying</th><th>Grievances</th><th>Published</th></tr></thead>
                  <tbody>{data.batches.map((b) => (
                    <tr key={b.id}>
                      <td><Link className="qname" href={`/faculty/assessments/${b.id}/insights`}>{b.title}</Link><div className="ms">{b.course}</div></td>
                      <td className="mono">{b.submitted}{b.mode === 'team' ? '' : `/${b.students}`}</td><td className="mono">{b.late}</td><td className="mono">{b.marked}</td>
                      <td className="mono">{b.avg ?? '—'}{b.max ? <span className="ms">/{b.max}</span> : null}</td><td className="mono">{b.median ?? '—'}</td>
                      <td className="mono" style={{ color: tone(b.pass) }}>{b.pass != null ? `${b.pass}%` : '—'}</td><td className="mono">{b.check}</td><td className="mono">{b.copying}</td>
                      <td className="mono">{b.grievances}{b.grievancesOpen ? <span className="ms"> ({b.grievancesOpen} open)</span> : null}</td>
                      <td>{b.resultsPublishedAt ? <span className="pill g">Yes</span> : <span className="pill n">No</span>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'students' && (
            <>
              <input className="in" style={{ maxWidth: 320 }} placeholder="Search name or university ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search students" />
              {!data.students.length ? <div className="card"><b>No marks yet</b><p className="sub">Students appear here once their projects are marked.</p></div> : (
                <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                  <table className="tbl t2" data-testid="student-table">
                    <thead><tr><th>Student</th>{data.assessments.map((t) => <th key={t}>{t}</th>)}<th>Average</th></tr></thead>
                    <tbody>{students.map((s) => (
                      <tr key={s.ids}><td><b>{s.name}</b><div className="ms">{s.ids}</div></td>
                        {data.assessments.map((t) => <td key={t} className="mono" style={{ color: tone(s.marks[t] ?? null) }}>{s.marks[t] != null ? `${s.marks[t]}%` : '—'}</td>)}
                        <td className="mono" style={{ color: tone(avgOf(s)) }}><b>{avgOf(s) != null ? `${avgOf(s)}%` : '—'}</b></td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === 'grievances' && (
            !data.grievances.length ? <div className="card"><b>No grievances</b><p className="sub">When a student says a reason looks wrong, it shows up here.</p></div> : (
              <div className="grid" style={{ gap: 10 }}>{data.grievances.map((g, i) => (
                <div key={g.id} className="card rise" style={{ padding: 16, animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                  <div className="ch"><span><b>{g.who}</b> <span className="ms">· {g.assessment} · {g.criterion}</span></span>
                    <span className={`pill ${g.state === 'open' ? 'a' : g.state === 'upheld' ? 'g' : 'n'}`}>{g.state}</span></div>
                  <p style={{ margin: '8px 0 0' }}>“{g.text}”</p>{g.ruling && <p className="ms" style={{ margin: '6px 0 0' }}>Ruling: {g.ruling}</p>}
                </div>
              ))}</div>
            )
          )}
        </>
      )}
    </main>
  );
}
