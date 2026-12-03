'use client';
import Link from 'next/link';
import { Bars } from '@/components/charts';
import { useMe } from '@/components/me-provider';
import { RoleGate } from '@/components/role-gate';
import { CountUp } from '@/components/swipe';
import { ErrorCard, Loading } from '@/components/ui';
import { countdown } from '@/lib/format';
import { useApi } from '@/lib/hooks';

export interface Batch {
  id: string; title: string; status: string; mode: string; course: string; dueAt: string | null; resultsPublishedAt: string | null; students: number; submitted: number; late: number;
  marking: number; marked: number; failed: number; check: number; copying: number; grievancesOpen: number; grievances: number; unreleased: number; max: number | null; avg: number | null; median: number | null; pass: number | null;
}
interface O {
  totals: { open: number; submitted: number; marked: number; toPublish: number; check: number; grievances: number };
  actions: { kind: string; text: string; href: string; tone: 'g' | 'a' | 'r' | 'b' }[]; upcoming: Batch[]; batches: Batch[];
}
const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/** Faculty landing: Overview. What needs doing now, and how each batch is doing. */
export default function FacultyOverview() { return <RoleGate role="faculty"><Overview /></RoleGate>; }

function Overview() {
  const { me } = useMe();
  const { data, error, loading, reload } = useApi<O>('/v1/faculty/overview');
  const name = me.user.name.replace(/^(Dr|Prof)\.\s+/, '').split(' ').slice(-1)[0];
  const marked = data?.batches.filter((b) => b.avg != null && b.max) ?? [];
  return (
    <main className="wrap">
      <div className="head rise"><div><p className="eye" style={{ margin: 0 }}>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>{hello()}, {me.user.name.startsWith('Prof') ? 'Prof.' : me.user.name.startsWith('Dr') ? 'Dr' : ''} {name}</h1>
        <p className="sub">{data ? (data.actions.length ? `${data.actions.length} thing${data.actions.length > 1 ? 's' : ''} need${data.actions.length > 1 ? '' : 's'} your attention.` : 'Nothing needs your attention right now.') : 'Loading…'}</p></div>
        <Link className="btn p" href="/faculty/assessments">Assessments</Link></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && (
        <>
          <div className="grid g3 rise" style={{ animationDelay: '60ms' }} data-testid="faculty-totals">
            {([['Open assessments', data.totals.open, 'var(--b)'], ['Projects submitted', data.totals.submitted, 'var(--ink)'], ['Marked by AI', data.totals.marked, 'var(--g)'],
              ['Ready to publish', data.totals.toPublish, 'var(--g)'], ['Marked “Check”', data.totals.check, 'var(--a)'], ['Open grievances', data.totals.grievances, 'var(--r)']] as const).map(([l, n, c]) => (
              <div key={l} className="card kpi"><b className="mono" style={{ color: n ? c : 'var(--ink3)' }}><CountUp to={n} /></b><span className="ms">{l}</span></div>
            ))}
          </div>
          <div className="split rise" style={{ animationDelay: '120ms' }}>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h2>Needs your attention</h2>
              {!data.actions.length && <p className="sub">You’re all caught up.</p>}
              {data.actions.map((x, i) => (
                <Link key={i} href={x.href} className="act" data-testid="action" style={{ animation: `rise .4s ${i * 50}ms both` }}>
                  <span className="adot" style={{ background: `var(--${x.tone})` }} /><span style={{ flex: 1 }}>{x.text}</span><span className="t-g">→</span>
                </Link>
              ))}
            </section>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h2>Coming up</h2>
              {!data.upcoming.length && <p className="sub">No deadlines ahead.</p>}
              {data.upcoming.map((b) => (
                <Link key={b.id} href={`/faculty/assessments/${b.id}/insights`} className="act" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <span className="ch"><b>{b.title}</b><span className="pill b">{countdown(b.dueAt)}</span></span>
                  <span className="sbar"><i style={{ width: `${b.students ? (b.submitted / b.students) * 100 : 0}%`, background: 'var(--g)' }} /></span>
                  <span className="ms">{b.submitted} {b.mode === 'team' ? 'teams submitted' : `of ${b.students} submitted`}</span>
                </Link>
              ))}
            </section>
          </div>
          {marked.length > 0 && (
            <section className="card rise" style={{ animationDelay: '180ms', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="ch"><h2>Batch averages</h2><Link className="ms" href="/faculty/reports">All reports →</Link></div>
              <Bars label="Average mark by assessment" unit="%" max={100}
                data={marked.map((b) => ({ label: b.title, value: Math.round((b.avg! / b.max!) * 100), hint: `${b.marked} marked · pass ${b.pass ?? '—'}%` }))} />
            </section>
          )}
        </>
      )}
    </main>
  );
}
