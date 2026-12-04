'use client';
import Link from 'next/link';
import { GreenRing, Trend } from '@/components/charts';
import { Icon, projectIcon } from '@/components/icons';
import { RoleGate } from '@/components/role-gate';
import { CountUp } from '@/components/swipe';
import { ErrorCard, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { when, type StudentGrade } from '@/lib/student';

const out10 = (g: StudentGrade) => Math.round(((g.final! / g.max!) * 10) * 10) / 10;
const BUCKETS: [string, (v: number) => boolean][] = [['9 – 10', (v) => v >= 9], ['8 – 9', (v) => v >= 8 && v < 9], ['7 – 8', (v) => v >= 7 && v < 8], ['6 – 7', (v) => v >= 6 && v < 7], ['< 6', (v) => v < 6]];

/** Student Grades (redesign, 4 Dec 2026): overall grade, every project with its state, the trend and the spread. Marks only after faculty publish. */
export default function GradesPage() { return <RoleGate role="student"><Grades /></RoleGate>; }

function Grades() {
  const { data, error, loading, reload } = useApi<{ items: StudentGrade[] }>('/v1/student/grades');
  const items = data?.items ?? [];
  const evaluated = items.filter((g) => g.published && g.final != null && g.max);
  const overall = evaluated.length ? Math.round((evaluated.reduce((n, g) => n + out10(g), 0) / evaluated.length) * 10) / 10 : null;
  const rows = [...items].sort((a, b) => Number(b.published && b.final != null) - Number(a.published && a.final != null) || (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''));
  const trend = [...evaluated].sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '')).map((g) => ({ x: g.submittedAt ? new Date(g.submittedAt).toLocaleDateString('en-IN', { month: 'short' }) : '', y: out10(g) }));

  return (
    <main className="wrap">
      <div className="xhero rise"><div><h1>Grades</h1><p className="sub">Your performance across all evaluated projects and assessments.</p></div></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !items.length && <div className="card"><b>No projects yet</b><p className="sub">Results appear here once your faculty publish them.</p></div>}
      {items.length > 0 && <>
        <div className="xgtop rise" style={{ animationDelay: '40ms' }}>
          <div className="xover" data-testid="overall">
            {overall != null ? <GreenRing value={overall} max={10} size={86} /> : <span className="xico n" style={{ width: 64, height: 64 }}><Icon n="hourglass" s={26} /></span>}
            <span className="sep" aria-hidden />
            <div><b style={{ display: 'block' }}>Overall grade</b><span className="sub">{evaluated.length ? `Across ${evaluated.length} evaluated project${evaluated.length > 1 ? 's' : ''}` : 'Shows once a result is out'}</span></div>
          </div>
          {([['layers', items.length, 'Projects', ''], ['check', evaluated.length, 'Evaluated', ''], ['clock', items.length - evaluated.length, 'Pending', 'n']] as const).map(([ic, n, l, t]) => (
            <div key={l} className="xtile" style={{ cursor: 'default' }}><span className={`xico ${t}`}><Icon n={ic} s={20} /></span><span><b className="mono"><CountUp to={n} /></b><span className="lab">{l}</span></span></div>
          ))}
        </div>

        <div className="xgrades rise" style={{ animationDelay: '80ms' }}>
          <section className="xpanel" style={{ minHeight: 380 }}>
            <div className="xph"><h2>Evaluated projects</h2></div>
            <div className="xgt" role="table" aria-label="Your projects">
              <div className="r h" role="row"><span /><span role="columnheader">Project</span><span role="columnheader">Course</span><span role="columnheader">Submitted on</span><span role="columnheader">Grade</span><span /></div>
              {rows.map((g) => {
                const done = g.published && g.final != null;
                return (
                  <Link key={g.id} href={`/student/grades/${g.id}`} className="r" role="row" data-testid="grade-card">
                    <span className="xsq" style={{ width: 40, height: 40 }}><Icon n={projectIcon(g.id, g.kind)} s={18} /></span>
                    <b>{g.title}</b>
                    <span className="xchip">{g.course}</span>
                    <span className="ms">{g.submittedAt ? when(g.submittedAt) : '—'}</span>
                    <span>{done ? <span className="xgp g" data-testid="grade">{g.final} / {g.max}</span>
                      : <span className="xgp">{g.updating ? 'Being updated' : g.submittedAt ? 'Pending' : 'Not evaluated'}</span>}</span>
                    <Icon n="arrow" s={16} />
                  </Link>
                );
              })}
            </div>
          </section>
          <div className="dcol" style={{ gap: 16 }}>
            <section className="xpanel">
              <div className="xph"><h2>Grade trend</h2></div>
              {trend.length ? <Trend points={trend} max={10} label="Marks out of 10 over time" /> : <span className="sub">Your marks show here once results are out.</span>}
            </section>
            <section className="xpanel">
              <div className="xph"><h2>Grade distribution</h2></div>
              <div className="xdist">{BUCKETS.map(([l, test]) => {
                const n = evaluated.filter((g) => test(out10(g))).length;
                const pct = evaluated.length ? Math.round((n / evaluated.length) * 100) : 0;
                return <div key={l} className="r"><span>{l}</span><span className="tr"><i style={{ width: `${pct}%` }} /></span><span>{pct}%</span></div>;
              })}</div>
            </section>
          </div>
        </div>
      </>}
    </main>
  );
}
