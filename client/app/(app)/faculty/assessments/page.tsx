'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CreateModal } from '@/components/create-assessment';
import { Icon, projectIcon } from '@/components/icons';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Field, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { STAGES, bucket, isStage, useCourse, withCourse, type Batch } from '@/lib/faculty';
import { json, useApi } from '@/lib/hooks';

interface Item { id: string; courseId: string; title: string; kind: string; status: 'draft' | 'published' | 'closed'; mode: string; dueAt: string | null; course: string; sections: string[]; students: number; submitted: number; teams: boolean }
interface C { id: string; code: string; name: string }

/** Faculty assessments across their courses (prototype facultyAssess). */
export default function AssessmentsPage() { return <RoleGate role="faculty"><List /></RoleGate>; }

function List() {
  const router = useRouter();
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const params = useSearchParams();
  const [course, setCourse] = useCourse();
  const st0 = params.get('stage');
  const only = isStage(st0) ? st0 : null; // ?stage= from the dashboard's tiles and status bar
  const setStage = (s: string | null) => router.replace(withCourse('/faculty/assessments', course, { stage: s }), { scroll: false });
  const { data, error, loading, reload } = useApi<{ items: Item[] }>(withCourse('/v1/faculty/assessments', null, { courseId: course }));
  const courses = useApi<{ items: C[] }>('/v1/faculty/courses');
  const [create, setCreate] = useState(false);
  const ov = useApi<{ batches: Batch[] }>(withCourse('/v1/faculty/overview', null, { courseId: course }));
  const stats = new Map((ov.data?.batches ?? []).map((b) => [b.id, b]));
  const shown = (i: Item) => !only || (stats.has(i.id) ? bucket(stats.get(i.id)!) === only : (only === 'draft') === (i.status === 'draft'));
  const count = (k: string) => (ov.data?.batches ?? []).filter((b) => bucket(b) === k).length;
  async function clone(i: Item) {
    try { const r = await api<{ id: string }>(`/v1/assessments/${i.id}/clone`, json('POST')); toast('Copy created as a draft'); router.push(`/faculty/assessments/${r.id}`); } catch (e) { toast(errText(e)); }
  }
  async function del(i: Item) {
    if (!await confirm(`Delete the draft “${i.title}”?`, 'Delete', true)) return;
    try { await api(`/v1/assessments/${i.id}`, json('DELETE')); toast('Draft deleted'); reload(); } catch (e) { toast(errText(e)); }
  }
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'' | 'individual' | 'team'>('');
  const view = params.get('view') === 'grid' ? 'grid' : 'rows';
  const setView = (v: 'rows' | 'grid') => router.replace(withCourse('/faculty/assessments', course, { stage: only, view: v === 'grid' ? 'grid' : null }), { scroll: false });
  const all = (data?.items ?? []).filter(shown)
    .filter((i) => (!q || `${i.title} ${i.course}`.toLowerCase().includes(q.toLowerCase())) && (!mode || i.mode === mode))
    .sort((x, y) => (x.status === 'draft' ? 1 : 0) - (y.status === 'draft' ? 1 : 0) || (y.dueAt ?? '').localeCompare(x.dueAt ?? ''));
  const pillOf = (i: Item): [string, string] => {
    const st = stats.get(i.id);
    if (i.status === 'draft') return ['n', 'Draft'];
    if (!st) return ['n', ov.loading ? '…' : '—']; // stage numbers still loading: don't guess "Open"
    const k = bucket(st);
    if (k === 'closed') return ['n', 'Closed · nothing submitted'];
    if (k === 'marking') return ['b', 'AI marking'];
    if (k === 'open') return ['b', 'Open for submissions'];
    if (k === 'ready') return ['a', st?.marked ? `${st.unreleased || st.marked} ready to publish` : 'Waiting for AI marking'];
    if (k === 'grievances') return ['r', `${st!.grievancesOpen} grievance${st!.grievancesOpen > 1 ? 's' : ''}`];
    return ['g', 'Published'];
  };
  const visibleStages = STAGES.filter(([k]) => k !== 'grievances' || count(k) > 0 || only === k);
  return (
    <main className="wrap">
      <div className="xhero rise"><div><h1>Assessments</h1><p className="sub">Create, manage, and evaluate student submissions.</p></div><button className="btn p" onClick={() => setCreate(true)}>+ Create assessment</button></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && data.items.length > 0 && (
        <div className="chips rise" role="group" aria-label="Filter by stage" data-testid="stage-filter">
          <button className={`chip ${!only ? 'on' : ''}`} aria-pressed={!only} onClick={() => setStage(null)}>All ({data.items.length})</button>
          {visibleStages.map(([k, l]) => <button key={k} className={`chip ${only === k ? 'on' : ''}`} aria-pressed={only === k} onClick={() => setStage(only === k ? null : k)}>{l} ({count(k)})</button>)}
        </div>
      )}
      {data && data.items.length > 0 && (
        <div className="xbar rise" style={{ animationDelay: '40ms' }}>
          <label className="xsearch"><Icon n="search" s={17} /><input className="xsin" placeholder="Search assessments…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search assessments" /></label>
          <select className="xsel" style={{ marginLeft: 'auto' }} value={course ?? ''} onChange={(e) => setCourse(e.target.value || null)} aria-label="Course">
            <option value="">Course: All</option>{(courses.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
          </select>
          <select className="xsel" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} aria-label="Type">
            <option value="">Type: All</option><option value="individual">Individual</option><option value="team">Team</option>
          </select>
          <div className="xseg" style={{ marginLeft: 0 }} role="group" aria-label="View">
            <button className={`ic ${view === 'rows' ? 'on' : ''}`} aria-pressed={view === 'rows'} aria-label="Card rows" onClick={() => setView('rows')}><Icon n="grid" s={18} /></button>
            <button className={`ic ${view === 'grid' ? 'on' : ''}`} aria-pressed={view === 'grid'} aria-label="Compact grid" onClick={() => setView('grid')}><Icon n="list" s={18} /></button>
          </div>
        </div>
      )}
      {data && !data.items.length && <div className="card" data-testid="no-assessments"><b>No assessments yet</b><p className="sub">Create one to get started. You can start from a programme rubric template.</p></div>}
      {data && data.items.length > 0 && !all.length && <div className="card"><b>Nothing matches</b><p className="sub">{only ? <>No assessment is “{STAGES.find(([k]) => k === only)?.[1]}” right now. </> : null}<button className="lnk" onClick={() => { setQ(''); setMode(''); setStage(null); }}>Show all</button></p></div>}
      {all.length > 0 && (
        <div className={view === 'grid' ? 'xgridv' : 'dcol'} style={view === 'grid' ? undefined : { gap: 10 }}>
          {all.map((i, k) => {
            const st = stats.get(i.id);
            const draft = i.status === 'draft';
            const due = i.dueAt ? new Date(i.dueAt) : null;
            const total = i.teams ? Math.max(i.submitted, 1) : i.students;
            const [tone, label] = pillOf(i);
            const open = draft ? `/faculty/assessments/${i.id}` : `/faculty/assessments/${i.id}/insights`;
            const items: [string, () => void, boolean?][] = draft
              ? [['Edit', () => router.push(`/faculty/assessments/${i.id}`)], ['Clone', () => clone(i)], ['Delete', () => del(i), true]]
              : [['Results', () => router.push(`/faculty/assessments/${i.id}/results`)], ['Students', () => router.push(`/faculty/assessments/${i.id}/students`)], ['Edit', () => router.push(`/faculty/assessments/${i.id}`)], ['Clone', () => clone(i)]];
            return (
              <div key={i.id} className="xar rise" data-testid="assessment-row" style={{ animationDelay: `${Math.min(k, 8) * 40}ms` }}>
                <span className="xsq"><Icon n={projectIcon(i.id, i.kind)} s={20} /></span>
                <div><span className="eye">{i.course}</span>
                  <div className="t"><Link href={open} aria-label={`Open ${i.title}`}>{i.title}</Link></div>
                  <span className="ms">{i.mode === 'team' ? 'Team' : 'Individual'} · {due ? `Due ${due.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'No due date'}</span></div>
                <div className="prog">
                  {draft ? <span className="ms">Not visible to students yet</span> : <>
                    <div className="xprog"><i style={{ width: `${total ? Math.min(100, (i.submitted / total) * 100) : 0}%` }} /></div>
                    <span className="ms" data-testid="submitted-count">{i.submitted} {i.teams ? `team${i.submitted === 1 ? '' : 's'} submitted` : `of ${i.students} submitted`}</span></>}
                </div>
                <div className="avg">{st?.avg != null && st.max ? <><b>{st.avg} / {st.max}</b><span className="ms">Average</span></> : <b className="ms" style={{ fontWeight: 500 }}>—</b>}</div>
                <span className="stat"><span className={`pill ${tone}`}>{label}</span></span>
                <div className="acts2">
                  <Link className="xib" href={draft ? `/faculty/assessments/${i.id}` : `/faculty/assessments/${i.id}/results`} aria-label={draft ? `Continue editing ${i.title}` : `${st?.unreleased ? 'Review results of' : 'Results for'} ${i.title}`}><Icon n="arrow" s={17} /></Link>
                  <Kebab items={items} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {create && <CreateModal courses={courses.data?.items ?? []} initial={course ?? undefined} onClose={() => setCreate(false)} onCreated={(id) => router.push(`/faculty/assessments/${id}`)} />}
      {node}
    </main>
  );
}

/** ⋯ menu for the less common actions. */
function Kebab({ items }: { items: [string, () => void, boolean?][] }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="kebab" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button className="xib" aria-label="More actions" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="dots" s={18} /></button>
      {open && <div className="menu" role="menu">{items.map(([l, fn, danger]) => <button key={l} role="menuitem" className={danger ? 'del' : ''} onClick={() => { setOpen(false); fn(); }}>{l}</button>)}</div>}
    </span>
  );
}

