'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreateModal } from '@/components/create-assessment';
import { RoleGate } from '@/components/role-gate';
import type { Batch } from '../page';
import { ErrorCard, Field, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';

interface Item { id: string; title: string; status: 'draft' | 'published' | 'closed'; mode: string; dueAt: string | null; course: string; sections: string[]; students: number; submitted: number; teams: boolean }
interface C { id: string; code: string; name: string }
const STATUS: Record<Item['status'], [string, string]> = { draft: ['n', 'Draft'], published: ['g', 'Open'], closed: ['b', 'Closed'] };

/** Faculty assessments across their courses (prototype facultyAssess). */
export default function AssessmentsPage() { return <RoleGate role="faculty"><List /></RoleGate>; }

function List() {
  const router = useRouter();
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data, error, loading, reload } = useApi<{ items: Item[] }>('/v1/faculty/assessments');
  const courses = useApi<{ items: C[] }>('/v1/faculty/courses');
  const [create, setCreate] = useState(false);
  const ov = useApi<{ batches: Batch[] }>('/v1/faculty/overview');
  const stats = new Map((ov.data?.batches ?? []).map((b) => [b.id, b]));
  const live = data?.items.filter((i) => i.status !== 'draft') ?? [];
  const drafts = data?.items.filter((i) => i.status === 'draft') ?? [];
  async function clone(i: Item) {
    try { const r = await api<{ id: string }>(`/v1/assessments/${i.id}/clone`, json('POST')); toast('Copy created as a draft'); router.push(`/faculty/assessments/${r.id}`); } catch (e) { toast(errText(e)); }
  }
  async function del(i: Item) {
    if (!await confirm(`Delete the draft “${i.title}”?`, 'Delete', true)) return;
    try { await api(`/v1/assessments/${i.id}`, json('DELETE')); toast('Draft deleted'); reload(); } catch (e) { toast(errText(e)); }
  }
  return (
    <main className="wrap">
      <div className="head"><div><h1>Assessments</h1><p className="sub">Tap one to see how students did and how the AI marked.</p></div><button className="btn p" onClick={() => setCreate(true)}>+ Create assessment</button></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !data.items.length && <div className="card" data-testid="no-assessments"><b>No assessments yet</b><p className="sub">Create one to get started. You can start from a programme rubric template.</p></div>}
      {data && live.length > 0 && (
        <div className="grid g2">
          {live.map((i, k) => {
            const st = stats.get(i.id);
            const due = i.dueAt ? new Date(i.dueAt) : null;
            const past = !!due && due.getTime() < Date.now();
            const total = i.teams ? Math.max(i.submitted, 1) : i.students;
            const phase = !st ? 'Open' : st.resultsPublishedAt && !st.unreleased ? 'Results published' : st.unreleased ? `${st.unreleased} ready to publish` : st.marking ? 'AI marking…' : past ? 'Waiting for AI marking' : 'Open for submissions';
            return (
              <div key={i.id} className="card acard lift rise" data-testid="assessment-row" style={{ animationDelay: `${k * 50}ms` }}>
                <Link href={`/faculty/assessments/${i.id}/insights`} className="stretch" aria-label={`Open ${i.title}`} />
                <div className="ch"><span className="eye">{i.course} · {i.mode === 'team' ? 'Team' : 'Individual'}</span>
                  <span className={`pill ${st?.unreleased || (st?.resultsPublishedAt && !st.unreleased) ? 'g' : st?.grievancesOpen ? 'r' : past ? 'n' : 'b'}`}>{phase}</span></div>
                <h2>{i.title}</h2>
                <div>
                  <div className="sbar"><i style={{ width: `${total ? Math.min(100, (i.submitted / total) * 100) : 0}%`, background: 'var(--g)' }} /></div>
                  <div className="ch" style={{ marginTop: 6 }}><span className="ms" data-testid="submitted-count">{i.submitted} {i.teams ? `team${i.submitted === 1 ? '' : 's'} submitted` : `of ${i.students} submitted`}</span>
                    <span className="ms">{due ? `${past ? 'Closed' : 'Due'} ${due.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'No due date'}</span></div>
                </div>
                {st && (st.marked > 0 || st.grievancesOpen > 0) && (
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }} className="ms">
                    {st.avg != null && st.max ? <span>Average <b className="mono" style={{ color: 'var(--ink)' }}>{st.avg}/{st.max}</b></span> : null}
                    <span>{st.marked} marked</span>{st.check > 0 && <span className="t-a">{st.check} Check</span>}{st.grievancesOpen > 0 && <span style={{ color: 'var(--r)' }}>{st.grievancesOpen} grievance{st.grievancesOpen > 1 ? 's' : ''}</span>}
                  </div>
                )}
                <div className="acts" style={{ position: 'relative', zIndex: 1, marginTop: 'auto' }}>
                  <Link className={`btn ${st?.unreleased ? 'p' : ''}`} href={`/faculty/assessments/${i.id}/results`}>{st?.unreleased ? 'Review & publish' : 'Results'}</Link>
                  <Link className="btn" href={`/faculty/assessments/${i.id}/students`}>Students</Link>
                  <Kebab items={[['Edit', () => router.push(`/faculty/assessments/${i.id}`)], ['Clone', () => clone(i)]]} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {data && drafts.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2>Drafts</h2>
          <div className="card" style={{ padding: 0 }}>
            {drafts.map((i) => (
              <div key={i.id} className="lrow" data-testid="assessment-row" style={{ padding: '12px 18px', gap: 12 }}>
                <span style={{ flex: 1 }}><Link className="qname" href={`/faculty/assessments/${i.id}`}>{i.title}</Link><div className="ms">{i.course} · {i.mode === 'team' ? 'Team' : 'Individual'}</div></span>
                <span className="pill n">Draft</span>
                <Link className="abtn" href={`/faculty/assessments/${i.id}`}>Continue</Link>
                <Kebab items={[['Clone', () => clone(i)], ['Delete', () => del(i), true]]} />
              </div>
            ))}
          </div>
        </section>
      )}
      {create && <CreateModal courses={courses.data?.items ?? []} onClose={() => setCreate(false)} onCreated={(id) => router.push(`/faculty/assessments/${id}`)} />}
      {node}
    </main>
  );
}

/** ⋯ menu for the less common actions. */
function Kebab({ items }: { items: [string, () => void, boolean?][] }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="kebab" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button className="abtn icon" aria-label="More actions" aria-expanded={open} onClick={() => setOpen(!open)}>⋯</button>
      {open && <div className="menu" role="menu">{items.map(([l, fn, danger]) => <button key={l} role="menuitem" className={danger ? 'del' : ''} onClick={() => { setOpen(false); fn(); }}>{l}</button>)}</div>}
    </span>
  );
}

