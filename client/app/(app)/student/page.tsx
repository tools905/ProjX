'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { GreenRing } from '@/components/charts';
import { Icon, projectIcon } from '@/components/icons';
import { useMe } from '@/components/me-provider';
import { RoleGate } from '@/components/role-gate';
import { CountUp } from '@/components/swipe';
import { ErrorCard, Loading } from '@/components/ui';
import { countdown } from '@/lib/format';
import { daysLeft, useStudentWork, when, type StudentGrade, type StudentItem } from '@/lib/student';

const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
type Tab = 'todo' | 'waiting' | 'results';
type Sort = 'soon' | 'late' | 'course';

/** Student Home (redesign, 4 Dec 2026): tiles, one list of projects (filter by tab), and a rail with the next deadline, a calendar and quick links. */
export default function StudentHome() { return <RoleGate role="student"><Home /></RoleGate>; }

function Home() {
  const { me } = useMe();
  const w = useStudentWork();
  const { list, grades, items, todo, waiting, results } = w;
  const [tab, setTab] = useState<Tab | null>(null); // none chosen: every project, To do first
  const [sort, setSort] = useState<Sort>('soon');

  const live = waiting.some((a) => a.evaluation && ['waiting', 'queued', 'running'].includes(a.evaluation.state));
  // Poll only once the last round has answered: a newer request discards the older one's answer, so a poll faster
  // than the API would keep cancelling itself and grades would never load ("Results out" stuck at 0).
  const busy = list.loading || grades.loading;
  useEffect(() => { if (!live || busy) return; const t = setTimeout(() => { list.reload(); grades.reload(); }, 5000); return () => clearTimeout(t); }, [live, busy, list.reload, grades.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = useMemo(() => {
    const due = (a: { dueAt?: string | null }) => (a.dueAt ? +new Date(a.dueAt) : Infinity);
    return <T extends { dueAt?: string | null; course: string }>(xs: T[]) => [...xs].sort((x, y) => sort === 'course' ? x.course.localeCompare(y.course) || due(x) - due(y) : sort === 'late' ? due(y) - due(x) : due(x) - due(y));
  }, [sort]);
  const byId = new Map(items.map((a) => [a.id, a]));
  const nextDue = [...todo].filter((a) => a.dueAt && +new Date(a.dueAt) > Date.now()).sort((x, y) => +new Date(x.dueAt!) - +new Date(y.dueAt!))[0] ?? null;
  const first = me.user.name.split(' ')[0];
  const data = list.data;
  const line = !data ? (list.error ? '' : 'Loading your day…') : !items.length ? 'Nothing assigned yet.'
    : todo.length ? `You have ${todo.length} project${todo.length > 1 ? 's' : ''} to work on${nextDue ? `. Next due in ${countdown(nextDue.dueAt).replace(' left', '')} from now` : ''}.`
    : waiting.length ? 'All your work is in. We’ll tell you when results are out.' : 'You’re all caught up.';
  const show = (k: Tab) => !tab || tab === k;

  return (
    <main className="wrap">
      <div className="xhome">
        <div className="main2">
          <div className="xhero rise"><div>
            <span className="eye">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            <h1>{hello()}, {first} <span aria-hidden>👋</span></h1><p className="sub" data-testid="today-line">{line}</p></div>
          </div>
          {list.loading && !data && <Loading />}
          {list.error && <ErrorCard error={list.error} retry={list.reload} />}
          {data && !items.length && <div className="card rise" data-testid="nothing-assigned"><b>Nothing assigned yet</b><p className="sub">When your faculty publish an assessment, it shows up here and you get an email.</p></div>}

          {items.length > 0 && <>
            <div className="xtiles rise" style={{ ['--n' as string]: 3, animationDelay: '60ms' }}>
              {([['todo', todo.length, 'To do', 'doc'], ['waiting', waiting.length, 'Being evaluated', 'hourglass'], ['results', results.length, 'Results out', 'bars']] as const).map(([k, n, l, ic]) => (
                <button key={k} className={`xtile ${tab === k ? 'on' : ''}`} onClick={() => setTab(tab === k ? null : k)} aria-pressed={tab === k} data-testid={`stat-${k}`}>
                  <span className={`xico ${k === 'waiting' ? 'n' : ''}`}><Icon n={ic} s={20} /></span>
                  <span><b className="mono"><CountUp to={n} /></b><span className="lab">{l}</span></span>
                </button>
              ))}
            </div>

            <div className="xtabs rise" role="tablist" aria-label="Show" style={{ animationDelay: '100ms' }}>
              {([['todo', `To do (${todo.length})`], ['waiting', `Submitted (${waiting.length})`], ['results', `Results (${results.length})`]] as const).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(tab === k ? null : k)}>{l}</button>
              ))}
              <label className="xsort">Sort:
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort projects">
                  <option value="soon">Due soonest</option><option value="late">Due latest</option><option value="course">Course</option>
                </select>
              </label>
            </div>

            <div className="dcol rise" style={{ animationDelay: '140ms', gap: 12 }}>
              {show('todo') && order(todo).map((a) => <TodoCard key={a.id} a={a} />)}
              {show('waiting') && order(waiting).map((a) => <WaitCard key={a.id} a={a} />)}
              {show('results') && order(results.map((g) => ({ ...g, dueAt: byId.get(g.id)?.dueAt ?? null }))).map((g) => <ResultCard key={g.id} g={g} />)}
              {tab && !(tab === 'todo' ? todo : tab === 'waiting' ? waiting : results).length && (
                <div className="card"><span className="sub">{tab === 'todo' ? 'Nothing to do right now.' : tab === 'waiting' ? 'Nothing is being evaluated.' : 'No results yet. They appear once your faculty publish them.'}</span></div>
              )}
            </div>
          </>}
        </div>

        <aside className="rise" style={{ animationDelay: '120ms' }}>
          <section className="xpanel" data-testid="next-due">
            <div className="xph"><h2 style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span style={{ color: 'var(--g)', display: 'grid' }}><Icon n="cal" /></span>Next due</h2></div>
            {nextDue ? (
              <Link href={`/student/assessments/${nextDue.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, color: 'inherit', textDecoration: 'none' }}>
                <span><b style={{ display: 'block' }}>{nextDue.title}</b><span className="ms">{when(nextDue.dueAt)}</span></span>
                <span className="xpill" style={{ height: 26, fontSize: 12 }}>{daysLeft(nextDue.dueAt)}</span>
              </Link>
            ) : <span className="sub">Nothing due. Enjoy the break.</span>}
          </section>
          <Calendar items={items} start={nextDue?.dueAt ?? null} />
          <section className="xpanel">
            <div className="xph"><h2 style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span style={{ color: 'var(--g)', display: 'grid' }}><Icon n="link" /></span>Quick links</h2></div>
            <div className="xql">
              <Link href="/student/help#guidelines">Assessment guidelines <Icon n="ext" s={16} /></Link>
              <Link href="/student/help#marking">Rubric &amp; evaluation <Icon n="ext" s={16} /></Link>
              <Link href="/student/help#faqs">FAQs <Icon n="ext" s={16} /></Link>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}

/** Submit → AI evaluation → AI viva → Results, with the current step highlighted. */
function Steps({ at, team, viva }: { at: number; team: boolean; viva: boolean }) {
  // `at`: 0 team, 1 submit, 2 evaluation, 3 viva, 4 results (from the API's `step`).
  const cur = Math.max(1, at);
  const steps: [string, string, number][] = [['Submit', 'pencil', 1], ['AI evaluation', 'sparkle', 2], ...(viva ? [['AI viva', 'mic', 3] as [string, string, number]] : []), ['Results', 'bars', 4]];
  return (
    <ol className="xsteps" aria-label="Progress" data-testid="journey">
      {team && at === 0 && <li className="c" aria-current="step"><Icon n="people" s={14} />Team</li>}
      {steps.map(([l, ic, n]) => {
        const state = n < cur ? 'd' : n === cur && !(team && at === 0) ? 'c' : '';
        return <li key={l} className={state} aria-current={state === 'c' ? 'step' : undefined}><Icon n={state === 'd' ? 'check' : ic} s={14} />{state === 'd' && n === 1 ? 'Submitted' : l}</li>;
      })}
    </ol>
  );
}

/** A project still needing the student. The title link covers the card (opens the brief); the button goes straight to the next step. */
function TodoCard({ a }: { a: StudentItem }) {
  const left = a.dueAt ? new Date(a.dueAt).getTime() - Date.now() : null;
  const urgent = left != null && left < 3 * 864e5;
  const span = a.opensAt && a.dueAt ? new Date(a.dueAt).getTime() - new Date(a.opensAt).getTime() : 14 * 864e5;
  const used = left == null ? 0 : Math.max(0.04, Math.min(1, 1 - left / span));
  // Only real actions get the big button; a waiting state is a line of text with a plain "Open brief".
  const ACTIONS = ['Submit your work', 'Form or join a team', 'You have a team invite', 'Update needed', 'Upload again', 'Replacing: submit again'];
  const actionable = ACTIONS.includes(a.next);
  const team = /team/i.test(a.next) && !/submit/i.test(a.next);
  const cta = a.next === 'Submit your work' ? (a.status === 'in_progress' ? 'Continue' : 'Submit work') : a.next;
  return (
    <article className="xpc lift" data-testid="assessment-card" style={{ position: 'relative' }}>
      <span className="xsq"><Icon n={projectIcon(a.id, a.kind)} s={20} /></span>
      <div className="mid">
        <div><span className="eye">{a.course}</span>
          <h2 className="t"><Link href={`/student/assessments/${a.id}`} className="stretch-title">{a.title}</Link></h2>
          <Steps at={a.step} team={a.mode === 'team'} viva={!!a.viva} /></div>
        <div className="xprog" aria-hidden><i style={{ width: `${used * 100}%`, background: urgent ? 'var(--a)' : 'var(--g)' }} /></div>
        <span className="meta">{a.mode === 'team' ? (a.team ?? 'Team work') : 'Individual'}<i>·</i>Due {when(a.dueAt)}</span>
        {!actionable && <span className="ms" data-testid="next" style={{ marginTop: -4 }}>{a.next}</span>}
      </div>
      <div className="right" style={{ position: 'relative', zIndex: 2 }}>
        <span className={`xpill ${urgent ? 'a' : ''}`}><Icon n="cal" s={15} />{countdown(a.dueAt) || 'Open'}</span>
        {actionable
          ? <Link className="btn p" href={team ? `/student/assessments/${a.id}` : `/student/assessments/${a.id}/submit`} data-testid="next">{cta} <Icon n="arrow" s={16} /></Link>
          : <Link className="btn" href={`/student/assessments/${a.id}`}>Open brief <Icon n="arrow" s={16} /></Link>}
      </div>
    </article>
  );
}

/** A handed-in project: where its AI evaluation is (no marks until faculty publish). */
function WaitCard({ a }: { a: StudentItem }) {
  const e = a.evaluation;
  const status = !e ? 'Waiting for your faculty' : e.state === 'running' ? `AI evaluation ${e.pct}% done`
    : e.state === 'queued' ? `In the evaluation queue${e.position ? ` · #${e.position}` : ''}` : e.state === 'scheduled' ? 'Being evaluated'
    : e.state === 'done' ? 'Evaluated · waiting for faculty to publish' : 'Waiting for AI evaluation';
  return (
    <article className="xpc lift" data-testid="assessment-card" style={{ position: 'relative' }}>
      <span className="xsq"><Icon n={projectIcon(a.id, a.kind)} s={20} /></span>
      <div className="mid">
        <div><span className="eye">{a.course}</span>
          <h2 className="t"><Link href={`/student/assessments/${a.id}`} className="stretch-title">{a.title}</Link></h2>
          <Steps at={a.step} team={false} viva={!!a.viva} /></div>
        <span className="meta" data-testid="next">Submitted{a.late ? ' late' : ''}<i>·</i>Receipt {a.receipt}<i>·</i>{a.next === 'Results are out' ? 'Results are out' : status}</span>
      </div>
      <div className="right" style={{ position: 'relative', zIndex: 2 }}>
        <span className={`xpill ${a.late ? 'a' : ''}`}>Submitted{a.late ? ' late' : ''}</span>
        {a.viva && (a.viva.status === 'open' || a.viva.status === 'in_progress')
          ? <Link className="btn p" href={`/student/assessments/${a.id}/viva`} data-testid="card-viva">{a.viva.status === 'open' ? 'Take AI viva' : 'Rejoin viva'} <Icon n="mic" s={16} /></Link>
          : <Link className="btn" href={`/student/assessments/${a.id}/submit`}>Open receipt <Icon n="ext" s={16} /></Link>}
      </div>
    </article>
  );
}

/** Results are out: the mark and a way to the reasons. */
function ResultCard({ g }: { g: StudentGrade }) {
  return (
    <article className="xpc lift" data-testid="result-card" style={{ position: 'relative' }}>
      <span className="xsq"><Icon n={projectIcon(g.id, g.kind)} s={20} /></span>
      <div className="mid"><div><span className="eye">{g.course}</span>
        <h2 className="t" style={{ margin: '2px 0 0' }}><Link href={`/student/grades/${g.id}`} className="stretch-title">{g.title}</Link></h2></div></div>
      <div className="right c" style={{ position: 'relative', zIndex: 2 }}>
        <GreenRing value={g.final!} max={g.max!} size={76} />
        <Link className="btn" style={{ borderColor: 'var(--gEdge)', color: 'var(--g)', background: 'var(--gTint)' }} href={`/student/grades/${g.id}`}>See feedback <Icon n="arrow" s={16} /></Link>
      </div>
    </article>
  );
}

/** Month view; days with a deadline are green and open that project. */
function Calendar({ items, start }: { items: StudentItem[]; start: string | null }) {
  const base = start ? new Date(start) : new Date();
  const [m, setM] = useState({ y: base.getFullYear(), mo: base.getMonth() });
  useEffect(() => { if (start) { const d = new Date(start); setM({ y: d.getFullYear(), mo: d.getMonth() }); } }, [start]);
  const first = new Date(m.y, m.mo, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(m.y, m.mo + 1, 0).getDate();
  const dueOn = new Map<number, StudentItem[]>();
  for (const a of items) {
    if (!a.dueAt) continue;
    const d = new Date(a.dueAt);
    if (d.getFullYear() === m.y && d.getMonth() === m.mo) dueOn.set(d.getDate(), [...(dueOn.get(d.getDate()) ?? []), a]);
  }
  const now = new Date();
  const isToday = (d: number) => now.getFullYear() === m.y && now.getMonth() === m.mo && now.getDate() === d;
  const move = (k: number) => setM(({ y, mo }) => { const d = new Date(y, mo + k, 1); return { y: d.getFullYear(), mo: d.getMonth() }; });
  return (
    <section className="xpanel" aria-label="Deadlines calendar" data-testid="calendar">
      <div className="xcalh">
        <button onClick={() => move(-1)} aria-label="Previous month"><Icon n="chevL" /></button>
        <b>{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</b>
        <button onClick={() => move(1)} aria-label="Next month"><Icon n="chevR" /></button>
      </div>
      <div className="xcal">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d} className="dow">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1, due = dueOn.get(d);
          return due
            ? <Link key={d} href={`/student/assessments/${due[0]!.id}`} className={`d due ${isToday(d) ? 'today' : ''}`} title={due.map((a) => `${a.title} · due ${when(a.dueAt)}`).join('\n')} aria-label={`${d}: ${due.map((a) => a.title).join(', ')} due`}>{d}</Link>
            : <span key={d} className={`d ${isToday(d) ? 'today' : ''}`}>{d}</span>;
        })}
      </div>
    </section>
  );
}
