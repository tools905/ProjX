'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { GroupedBars } from '@/components/charts';
import { Icon } from '@/components/icons';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, errText, useToast } from '@/components/ui';
import { downloadFile } from '@/lib/download';
import { useApi } from '@/lib/hooks';
import { useCourse, withCourse, type Batch, type FacultyCourse } from '@/lib/faculty';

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
  const router = useRouter();
  const params = useSearchParams();
  const [course] = useCourse();
  const { data, error, loading, reload } = useApi<R>(withCourse('/v1/faculty/reports', null, { courseId: course }));
  type Tab = 'batch' | 'students' | 'grievances';
  const fromUrl = (): Tab => { const t = params.get('tab'); return t === 'students' || t === 'grievances' ? t : 'batch'; };
  const [tab, setTabState] = useState<Tab>(fromUrl);
  useEffect(() => { setTabState(fromUrl()); }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const setTab = (t: Tab) => { setTabState(t); router.replace(withCourse('/faculty/reports', course, { tab: t === 'batch' ? null : t }), { scroll: false }); };
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const students = useMemo(() => (data?.students ?? []).filter((s) => !q || `${s.name} ${s.ids}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const avgOf = (s: R['students'][number]) => { const v = Object.values(s.marks).filter((x): x is number => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const courseList = useApi<{ items: FacultyCourse[] }>('/v1/faculty/courses');
  const studentCount = (courseList.data?.items ?? []).filter((c) => !course || c.id === course).reduce((n, c) => n + c.students, 0);
  const batches = data?.batches ?? [];
  const subs = batches.reduce((n, b) => n + b.submitted, 0);
  const marked = batches.filter((b) => b.avg != null && b.max);
  const weight = marked.reduce((n, b) => n + Math.max(1, b.marked), 0);
  const avg10 = marked.length ? Math.round((marked.reduce((n, b) => n + (b.avg! / b.max!) * 10 * Math.max(1, b.marked), 0) / weight) * 10) / 10 : null;
  const pass = marked.length ? Math.round(marked.reduce((n, b) => n + (b.pass ?? 0) * Math.max(1, b.marked), 0) / weight) : null;
  async function xlsx() { setBusy(true); try { await downloadFile(withCourse('/v1/faculty/reports/export', null, { courseId: course }), 'projx-faculty-reports.xlsx'); } catch (e) { toast(errText(e)); } finally { setBusy(false); } }
  return (
    <main className="wrap">
      <div className="xhero rise"><div><h1>Reports</h1><p className="sub">Track performance, submissions, and evaluation metrics {course ? 'in this course' : 'across your courses'}.</p></div>
        <button className="btn" style={{ borderColor: 'var(--g)', color: 'var(--g)' }} disabled={busy || !data} onClick={xlsx} data-testid="download-reports"><Icon n="download" s={17} />{busy ? 'Preparing…' : 'Download Excel'}</button></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && (
        <>
          <div className="xptabs" role="tablist">
            {([['batch', 'Batch performance'], ['students', `Students (${data.students.length})`], ['grievances', `Grievances (${data.grievances.length})`]] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>

          {tab === 'batch' && (
            <>
              <div className="xtiles rise" style={{ ['--n' as string]: 4 }} data-testid="report-kpis">
                {([['people', String(studentCount), 'Total students'], ['layers', String(subs), 'Total submissions'], ['bars', avg10 != null ? `${Math.round(avg10 * 10)}%` : '—', 'Average mark (all assessments)'], ['checkc', pass != null ? `${pass}%` : '—', 'Pass rate (≥ 40%)']] as const).map(([ic, v, l]) => (
                  <div key={l} className="xtile" style={{ cursor: 'default' }}><span className="xico"><Icon n={ic} s={20} /></span><span><b className="mono">{v}</b><span className="lab">{l}</span></span></div>
                ))}
              </div>
              {marked.length > 0 && (
                <section className="xpanel rise">
                  <div className="xph"><h2>Average and pass rate by assessment</h2>
                    <div className="xleg"><span><i style={{ background: 'var(--g)' }} />Average mark (% of total)</span><span><i style={{ background: 'color-mix(in srgb, var(--g) 45%, white)' }} />Pass rate (≥ 40%)</span></div></div>
                  <GroupedBars label="Average mark and pass rate by assessment" height={170}
                    series={[{ label: 'Average mark', color: 'var(--g)' }, { label: 'Pass rate', color: 'color-mix(in srgb, var(--g) 45%, white)' }]}
                    groups={marked.map((b) => ({ label: b.title, values: [Math.round((b.avg! / b.max!) * 100), b.pass ?? 0] }))} />
                </section>
              )}
              <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
                <table className="tbl t2" data-testid="batch-table">
                  <thead><tr><th>Assessment</th><th>Submitted</th><th>Marked</th><th>Average</th><th>Median</th><th>Pass rate</th><th>Grievances</th><th>Published</th></tr></thead>
                  <tbody>{data.batches.map((b) => (
                    <tr key={b.id}>
                      <td><Link className="qname" href={`/faculty/assessments/${b.id}/insights`}>{b.title}</Link><div className="ms">{b.course}</div></td>
                      <td className="mono">{b.submitted}{b.mode === 'team' ? '' : ` / ${b.students}`}{b.late ? <span className="ms"> ({b.late} late)</span> : null}</td><td className="mono">{b.marked}</td>
                      <td className="mono">{b.avg ?? '–'}{b.max && b.avg != null ? <span className="ms"> / {b.max}</span> : null}</td><td className="mono">{b.median ?? '–'}</td>
                      <td className="mono" style={{ color: tone(b.pass) }}>{b.pass != null ? `${b.pass}%` : '–'}</td>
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
