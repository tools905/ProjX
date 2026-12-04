'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Icon } from '@/components/icons';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading } from '@/components/ui';
import { useStudentWork, when, type StudentItem } from '@/lib/student';

type Col = 'todo' | 'prog' | 'done';
const COLS: [Col, string, string][] = [['todo', 'To do', 'cal'], ['prog', 'In progress', 'pulse'], ['done', 'Submitted', 'checkc']];
const colOf = (a: StudentItem): Col => (a.status === 'submitted' ? 'done' : a.status === 'in_progress' ? 'prog' : 'todo');

/** Student Assessments (redesign, 4 Dec 2026): every project on a Kanban board (To do · In progress · Submitted), or as a list. */
export default function StudentAssessments() { return <RoleGate role="student"><Board /></RoleGate>; }

function Board() {
  const router = useRouter();
  const params = useSearchParams();
  const { list, items, gradeOf } = useStudentWork();
  const [q, setQ] = useState('');
  const [course, setCourse] = useState('');
  const [status, setStatus] = useState<'' | Col | 'results'>('');
  const view = params.get('view') === 'list' ? 'list' : 'kanban';
  const setView = (v: 'kanban' | 'list') => router.replace(v === 'list' ? '/student/assessments?view=list' : '/student/assessments', { scroll: false });
  const courses = [...new Set(items.map((a) => a.course))].sort();
  const shown = items.filter((a) => (!q || `${a.title} ${a.course}`.toLowerCase().includes(q.toLowerCase())) && (!course || a.course === course)
    && (!status || (status === 'results' ? !!gradeOf(a.id) : colOf(a) === status)));
  const cols = COLS.map(([k, l, ic]) => [k, l, ic, shown.filter((a) => colOf(a) === k).sort((x, y) => (x.dueAt ?? '').localeCompare(y.dueAt ?? ''))] as const);

  return (
    <main className="wrap">
      <div className="xhero rise"><div><h1>Assessments</h1><p className="sub">All your projects and evaluations, in one place.</p></div></div>
      <div className="xbar rise" style={{ animationDelay: '40ms' }}>
        <label className="xsearch"><Icon n="search" s={17} /><input className="xsin" placeholder="Search projects…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" /></label>
        <select className="xsel" value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Course">
          <option value="">Course: All</option>{courses.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="xsel" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status">
          <option value="">Status: All</option><option value="todo">To do</option><option value="prog">In progress</option><option value="done">Submitted</option><option value="results">Results out</option>
        </select>
        <div className="xseg" role="group" aria-label="View">
          <button className={view === 'kanban' ? 'on' : ''} aria-pressed={view === 'kanban'} onClick={() => setView('kanban')}><Icon n="kanban" s={17} />Kanban</button>
          <button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}><Icon n="list" s={17} />List</button>
        </div>
      </div>

      {list.loading && !list.data && <Loading />}
      {list.error && <ErrorCard error={list.error} retry={list.reload} />}
      {list.data && !items.length && <div className="card"><b>Nothing assigned yet</b><p className="sub">When your faculty publish an assessment, it shows up here and you get an email.</p></div>}

      {items.length > 0 && view === 'kanban' && (
        <div className="xkan rise" style={{ animationDelay: '80ms' }} data-testid="kanban">
          {cols.map(([k, l, ic, xs]) => (
            <section key={k} className={`xcol ${k}`} aria-label={l} data-testid={`col-${k}`}>
              <header><Icon n={ic} s={20} />{l}<span className="cnt">{xs.length}</span></header>
              <div className="body">
                {!xs.length && <div className="empty">{k === 'todo' ? 'Nothing waiting to start.' : k === 'prog' ? 'Nothing in progress.' : 'Nothing submitted yet.'}</div>}
                {xs.map((a) => <KCard key={a.id} a={a} col={k} result={!!gradeOf(a.id)} />)}
              </div>
            </section>
          ))}
        </div>
      )}

      {items.length > 0 && view === 'list' && (
        <div className="xlist rise" style={{ animationDelay: '80ms' }} data-testid="assessment-list">
          <div className="r h"><span>Project</span><span>Course</span><span>Status</span><span>Due / submitted</span><span /></div>
          {!shown.length && <div className="r"><span className="sub">Nothing matches.</span></div>}
          {shown.map((a) => {
            const c = colOf(a), g = gradeOf(a.id);
            return (
              <Link key={a.id} className="r" href={g ? `/student/grades/${a.id}` : `/student/assessments/${a.id}`} data-testid="list-row">
                <b>{a.title}</b><span className="ms">{a.course}</span>
                <span>{g ? <span className="xgp g">{g.final} / {g.max}</span> : <span className={`xpill ${c === 'done' ? '' : c === 'prog' ? 'b' : 'a'}`} style={{ height: 26, fontSize: 12 }}>{c === 'done' ? 'Submitted' : c === 'prog' ? `In progress · ${a.complete}%` : 'To do'}</span>}</span>
                <span className="ms">{a.submittedAt ? `Submitted ${when(a.submittedAt)}` : `Due ${when(a.dueAt)}`}</span>
                <Icon n="arrow" s={16} />
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}

function KCard({ a, col, result }: { a: StudentItem; col: Col; result: boolean }) {
  const [open, setOpen] = useState(false);
  const brief = `/student/assessments/${a.id}`;
  const submit = `${brief}/submit`;
  const go = col === 'done' && result ? `/student/grades/${a.id}` : col === 'todo' ? brief : submit;
  const actions: [string, string][] = [['Open brief', brief], [col === 'done' ? 'Open receipt' : col === 'prog' ? 'Continue submission' : 'Submit work', submit], ...(result ? [['See result', `/student/grades/${a.id}`] as [string, string]] : [])];
  return (
    <article className={`xkc ${col}`} data-testid="kanban-card">
      <div className="top">
        <span className="eye">{a.course}</span>
        <span className="xmenu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
          <button className="xdots" aria-label={`More for ${a.title}`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="dots" s={18} /></button>
          {open && <div className="menu" role="menu">{actions.map(([l, h]) => <Link key={l} role="menuitem" href={h} onClick={() => setOpen(false)}>{l}</Link>)}</div>}
        </span>
      </div>
      <h3><Link href={go}>{a.title}</Link></h3>
      {col === 'prog' && <div className="xprog" aria-label={`${a.complete}% complete`}><i style={{ width: `${Math.max(4, a.complete)}%` }} /></div>}
      <div className="foot">
        {col === 'todo' && <><Icon n="cal" s={16} />{/team/i.test(a.next) && !/submit/i.test(a.next) ? a.next : `Due ${when(a.dueAt)}`}</>}
        {col === 'prog' && <span>{a.complete >= 100 ? 'Ready to submit' : `${a.complete}% complete`}</span>}
        {col === 'done' && (a.next === 'Update needed' || a.next === 'Upload again'
          ? <span className="t-a">{a.next}</span>
          : <><Icon n="check" s={16} />Submitted{a.late ? ' late' : ''} {when(a.submittedAt)}</>)}
        <span className="go" aria-hidden style={col === 'done' || col === 'prog' ? { color: 'var(--g)' } : undefined}><Icon n="arrow" s={17} /></span>
      </div>
    </article>
  );
}
