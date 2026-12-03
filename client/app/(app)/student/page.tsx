'use client';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Journey } from '@/components/journey';
import { useMe } from '@/components/me-provider';
import { RoleGate } from '@/components/role-gate';
import { CountUp, ScoreRing, Swipe } from '@/components/swipe';
import { ErrorCard, Loading } from '@/components/ui';
import { countdown } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Item {
  id: string; title: string; course: string; mode: string; opensAt: string | null; dueAt: string | null; status: string; next: string; team: string | null;
  receipt: string | null; late: boolean; step: number; evaluation: { state: string; pct: number; position?: number; startsAt?: string | null } | null;
}
interface Grade { id: string; title: string; course: string; published: boolean; final: number | null; max: number | null; updating: boolean }

const due = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'No due date');
const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/** Student landing: Today. What to do now (swipe), what is being evaluated, and results that are out. */
export default function StudentHome() { return <RoleGate role="student"><Today /></RoleGate>; }

function Today() {
  const { me } = useMe();
  const { data, error, loading, reload } = useApi<{ items: Item[] }>('/v1/student/assessments');
  const grades = useApi<{ items: Grade[] }>('/v1/student/grades');
  const items = data?.items ?? [];
  const results = (grades.data?.items ?? []).filter((g) => g.published && g.final != null);
  const resultIds = new Set(results.map((g) => g.id));
  // Done from the student's side: work is in and nothing is asked of them (results may or may not be out yet).
  const ACT = ['Update needed', 'Upload again', 'Replacing: submit again'];
  const handedIn = (a: Item) => !!a.receipt && !ACT.includes(a.next);
  const todo = items.filter((a) => !handedIn(a)).sort((x, y) => (x.dueAt ? +new Date(x.dueAt) : Infinity) - (y.dueAt ? +new Date(y.dueAt) : Infinity));
  const todoIds = new Set(todo.map((a) => a.id));
  const waiting = items.filter((a) => !todoIds.has(a.id) && !resultIds.has(a.id));

  const live = waiting.some((a) => a.evaluation && ['waiting', 'queued', 'running'].includes(a.evaluation.state));
  useEffect(() => { if (!live) return; const t = setInterval(() => { reload(); grades.reload(); }, 5000); return () => clearInterval(t); }, [live, reload, grades.reload]);

  const refs = { todo: useRef<HTMLElement>(null), waiting: useRef<HTMLElement>(null), results: useRef<HTMLElement>(null) };
  const jump = (k: keyof typeof refs) => refs[k].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const first = me.user.name.split(' ')[0];
  const line = !data ? (error ? '' : 'Loading your day…') : !items.length ? 'Nothing assigned yet.'
    : todo.length ? `You have ${todo.length} project${todo.length > 1 ? 's' : ''} to work on${todo[0]?.dueAt ? `. Next due ${countdown(todo[0].dueAt).replace(' left', '')} from now` : ''}.`
    : waiting.length ? 'All your work is in. We’ll tell you when results are out.' : 'You’re all caught up.';

  return (
    <main className="wrap">
      <div className="today-hero rise">
        <div><p className="eye" style={{ margin: 0 }}>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>{hello()}, {first}</h1><p className="sub" data-testid="today-line">{line}</p></div>
      </div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !items.length && <div className="card rise" data-testid="nothing-assigned"><b>Nothing assigned yet</b><p className="sub">When your faculty publish an assessment, it shows up here and you get an email.</p></div>}

      {items.length > 0 && (
        <div className="grid g3 g3s rise" style={{ animationDelay: '80ms' }}>
          {([['todo', todo.length, 'To do', 'var(--a)'], ['waiting', waiting.length, 'Being evaluated', 'var(--b)'], ['results', results.length, 'Results out', 'var(--g)']] as const).map(([k, n, l, c]) => (
            <button key={k} className="card stat lift" onClick={() => jump(k)} data-testid={`stat-${k}`}>
              <b className="mono" style={{ color: n ? c : 'var(--ink3)' }}><CountUp to={n} /></b><span className="ms">{l}</span>
            </button>
          ))}
        </div>
      )}

      {todo.length > 0 && (
        <section ref={refs.todo} className="rise" style={{ animationDelay: '140ms', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="secthead"><h2>To do</h2><span className="ms">Swipe · soonest first</span></div>
          <Swipe label="Projects to do">{todo.map((a) => <TodoCard key={a.id} a={a} />)}</Swipe>
        </section>
      )}

      {waiting.length > 0 && (
        <section ref={refs.waiting} className="rise" style={{ animationDelay: '200ms', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="secthead"><h2>Submitted</h2>{live && <span className="ms"><span className="livedot" /> Updating live</span>}</div>
          <Swipe label="Submitted projects">{waiting.map((a) => <WaitCard key={a.id} a={a} />)}</Swipe>
        </section>
      )}

      {results.length > 0 && (
        <section ref={refs.results} className="rise" style={{ animationDelay: '260ms', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="secthead"><h2>Results</h2><Link href="/student/grades" className="ms">All grades →</Link></div>
          <Swipe label="Results">{results.map((g) => (
            <Link key={g.id} href={`/student/grades/${g.id}`} className="card lift tcard" data-testid="result-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
              <ScoreRing value={g.final!} max={g.max!} size={92} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                <span className="eye">{g.course}</span><h2>{g.title}</h2>
                <span className="go">See why <span>→</span></span>
              </div>
            </Link>
          ))}</Swipe>
        </section>
      )}
    </main>
  );
}

/** A project still needing the student: what's next, with time left. */
function TodoCard({ a }: { a: Item }) {
  const left = a.dueAt ? new Date(a.dueAt).getTime() - Date.now() : null;
  const urgent = left != null && left < 3 * 864e5;
  const span = a.opensAt && a.dueAt ? new Date(a.dueAt).getTime() - new Date(a.opensAt).getTime() : 14 * 864e5;
  const used = left == null ? 0 : Math.max(0, Math.min(1, 1 - left / span));
  return (
    <Link href={`/student/assessments/${a.id}`} className="card lift tcard" data-testid="assessment-card">
      <div className="ch"><span className="eye">{a.course}</span><span className={`pill ${urgent ? 'a' : 'b'}`}>{countdown(a.dueAt) || 'Open'}</span></div>
      <h2>{a.title}</h2>
      <div className="tbar" aria-hidden><i style={{ width: `${used * 100}%`, background: urgent ? 'var(--a)' : 'var(--b)' }} /></div>
      <Journey team={a.mode === 'team'} at={a.step} />
      <span className="ms">{a.mode === 'team' ? (a.team ?? 'Team work') : 'Individual'} · due {due(a.dueAt)}</span>
      <div className="go" data-testid="next">Next: {a.next} <span>→</span></div>
    </Link>
  );
}

/** A submitted project: where its AI evaluation is (no marks until faculty publish). */
function WaitCard({ a }: { a: Item }) {
  const e = a.evaluation;
  const status = !e ? 'Waiting for your faculty' : e.state === 'running' ? `AI evaluation ${e.pct}% done`
    : e.state === 'queued' ? `In the evaluation queue${e.position ? ` · #${e.position}` : ''}` : e.state === 'scheduled' ? `AI evaluation starts ${due(e.startsAt ?? a.dueAt)}`
    : e.state === 'done' ? 'Evaluated · waiting for faculty to publish' : 'Waiting for AI evaluation';
  const pct = !e ? 0 : e.state === 'running' ? e.pct : e.state === 'done' ? 100 : 0;
  return (
    <Link href={`/student/assessments/${a.id}`} className="card lift tcard" data-testid="assessment-card">
      <div className="ch"><span className="eye">{a.course}</span><span className="pill g">Submitted{a.late ? ' late' : ''}</span></div>
      <h2>{a.title}</h2>
      <Journey team={a.mode === 'team'} at={a.step} />
      <div className="sbar" aria-label="AI evaluation progress"><i style={{ width: `${pct}%`, background: 'var(--b)' }} /></div>
      <b className="ms" data-testid="next">Submitted{a.late ? ' late' : ''} · receipt {a.receipt} · {a.next === 'Results are out' ? 'Results are out' : status}</b>
      <div className="go">Open receipt <span>→</span></div>
    </Link>
  );
}
