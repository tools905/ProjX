'use client';
import { useState } from 'react';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, errText, useToast } from '@/components/ui';
import { downloadFile } from '@/lib/download';
import { useApi } from '@/lib/hooks';

interface Fac { id: string; name: string; email: string; batches: number; students: number; assessments: number; submitted: number; evaluated: number; published: number; grievancesOpen: number; grievancesUpheld: number; grievancesRejected: number; flagged: number }
interface Batch { id: string; name: string; course: string; faculty: string; students: number; teams: number; assessments: number; submitted: number; average: number | null; highest: number | null; lowest: number | null; grievances: number; copyingFlags: number }
interface Asmt { id: string; title: string; course: string; faculty: string; mode: string; submitted: number; evaluated: number; published: string | null }
interface Gr { id: string; student: string; assessment: string; faculty: string; criterion: string; text: string; state: 'open' | 'upheld' | 'rejected'; ruling: string | null; clarification: string | null; ruledBy: string | null; raisedAt: string; daysOpen: number | null }
interface Learn { assessment: string; version: number; criterion: string; rule: string; source?: string; addedBy: string; addedAt: string; remarked: number }
interface Overview { programme: string; term?: string; faculty: Fac[]; batches: Batch[]; assessments: Asmt[]; grievances: Gr[]; learning: Learn[] }
interface Ranking { title: string; course: string; published: string | null; criteria: { name: string; max: number }[]; rows: { rank: number; name: string; members: string; final: number | null; max: number; scores: Record<string, number | null>; similarityPct: number | null; copyingPenaltyPct: number; check: boolean; grievances: number }[] }

type Tab = 'faculty' | 'batches' | 'rankings' | 'grievances' | 'learning';
const TABS: [Tab, string][] = [['faculty', 'Faculty'], ['batches', 'Batches'], ['rankings', 'Rankings'], ['grievances', 'Grievances'], ['learning', 'Learning loop']];
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—');
const n = (x: number | null) => (x == null ? '—' : x);

/** Programme manager: oversee every faculty member, batch, ranking and grievance, and download it all (read-only). */
export default function OverviewPage() { return <RoleGate role="programme_admin"><Overview /></RoleGate>; }

function Overview() {
  const toast = useToast();
  const { data: o, error, loading, reload } = useApi<Overview>('/v1/programme/overview');
  const [tab, setTab] = useState<Tab>('faculty');
  const [busy, setBusy] = useState('');
  async function download(only: Tab | 'all') {
    setBusy(only);
    try { await downloadFile(`/v1/programme/overview/export?only=${only}`, `projx-${only}.xlsx`); toast('Downloaded'); } catch (e) { toast(errText(e)); } finally { setBusy(''); }
  }
  if (loading && !o) return <main className="wrap"><Loading label="Gathering every batch and ranking…" /></main>;
  if (error || !o) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const open = o.grievances.filter((g) => g.state === 'open').length;
  return (
    <main className="wrap">
      <div className="head">
        <div><h1>Overview</h1><p className="sub">{o.programme}{o.term ? ` · ${o.term}` : ''} · everything faculty are running, read-only.</p></div>
        <button className="btn p" disabled={!!busy} onClick={() => download('all')}>{busy === 'all' ? 'Preparing…' : 'Download everything (Excel)'}</button>
      </div>
      <div className="grid g4" data-testid="overview-kpis">
        <div className="card stat"><b>{o.faculty.length}</b><span>Faculty</span></div>
        <div className="card stat"><b>{o.batches.length}</b><span>Batches · {o.batches.reduce((s, b) => s + b.students, 0)} students</span></div>
        <div className="card stat"><b>{o.assessments.filter((a) => a.published).length}<span className="ms"> / {o.assessments.length}</span></b><span>Assessments with results published</span></div>
        <div className="card stat"><b className={open ? 't-r' : ''}>{open}</b><span>Open grievances · {o.grievances.length} in total</span></div>
      </div>
      <div className="ch" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="tabs tabs2" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <button className="btn" disabled={!!busy} onClick={() => download(tab)}>{busy === tab ? 'Preparing…' : `Download ${TABS.find((t) => t[0] === tab)![1].toLowerCase()} (Excel)`}</button>
      </div>
      {tab === 'faculty' && <Table testid="faculty-table" empty="No faculty yet." head={['Faculty', 'Batches', 'Students', 'Assessments', 'Submitted', 'Evaluated', 'Published', 'Grievances (open / upheld / rejected)', 'To check']}
        rows={o.faculty.map((f) => [<><b>{f.name}</b><div className="ms">{f.email}</div></>, f.batches, f.students, f.assessments, f.submitted, f.evaluated, f.published,
          <span key="g" className={f.grievancesOpen ? 't-r' : ''}>{f.grievancesOpen} / {f.grievancesUpheld} / {f.grievancesRejected}</span>, f.flagged])} />}
      {tab === 'batches' && <Table testid="batches-table" empty="No batches yet." head={['Batch', 'Faculty', 'Students', 'Teams', 'Submitted', 'Average', 'Highest', 'Lowest', 'Grievances', 'Copying flags']}
        rows={o.batches.map((b) => [<><b>{b.name}</b><div className="ms">{b.course}</div></>, b.faculty, b.students, b.teams, b.submitted, n(b.average), n(b.highest), n(b.lowest), b.grievances, b.copyingFlags])} />}
      {tab === 'rankings' && <Rankings items={o.assessments} />}
      {tab === 'grievances' && <Table testid="grievances-table" empty="No grievances yet." head={['Student', 'Assessment', 'Faculty', 'Criterion', 'Grievance', 'Status', 'Ruling', 'Raised']}
        rows={o.grievances.map((g) => [g.student, g.assessment, g.faculty, g.criterion, <span key="t" className="ms">“{g.text}”</span>,
          <span key="s" className={`pill ${g.state === 'open' ? 'r' : g.state === 'upheld' ? 'g' : 'n'}`}>{g.state === 'open' ? `Open · ${g.daysOpen} d` : g.state === 'upheld' ? 'Upheld' : 'Not upheld'}</span>,
          <span key="r" className="ms">{g.ruling ?? '—'}</span>, when(g.raisedAt)])} />}
      {tab === 'learning' && <>
        <p className="ms" style={{ margin: 0 }}>Each line is a rule from a faculty mark change or an upheld grievance. The AI follows it on every later marking of that assessment; it is never trained on student data.</p>
        <Table testid="learning-table" empty="No rules added yet. They appear when faculty uphold a grievance or change an AI mark." head={['Assessment', 'Criterion', 'Rule the AI now follows', 'Source', 'Added by', 'Added', 'Rules version']}
          rows={o.learning.filter((l) => l.rule).map((l) => [l.assessment, l.criterion, l.rule, l.source ?? '—', l.addedBy, when(l.addedAt), `v${l.version}`])} />
      </>}
    </main>
  );
}

function Table({ head, rows, empty, testid }: { head: string[]; rows: React.ReactNode[][]; empty: string; testid: string }) {
  if (!rows.length) return <div className="card"><p className="sub" style={{ margin: 0 }}>{empty}</p></div>;
  return (
    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="tbl t2" data-testid={testid}>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** Pick an assessment to see its ranking (the same numbers faculty see). */
function Rankings({ items }: { items: Asmt[] }) {
  const marked = items.filter((a) => a.evaluated > 0);
  const [id, setId] = useState(marked[0]?.id ?? '');
  const { data: r, loading } = useApi<Ranking>(id ? `/v1/programme/overview/assessments/${id}` : null);
  if (!marked.length) return <div className="card"><p className="sub" style={{ margin: 0 }}>No assessment has been marked yet.</p></div>;
  return (
    <>
      <select className="in" style={{ maxWidth: 520 }} aria-label="Assessment" value={id} onChange={(e) => setId(e.target.value)}>
        {marked.map((a) => <option key={a.id} value={a.id}>{a.title} · {a.course} · {a.faculty}{a.published ? '' : ' (not published)'}</option>)}
      </select>
      {loading && !r ? <Loading /> : r && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="tbl t2" data-testid="ranking-table">
            <thead><tr><th>#</th><th>Team / student</th><th>Final</th>{r.criteria.map((c) => <th key={c.name}>{c.name}<div className="ms">/ {c.max}</div></th>)}<th>Copying</th><th /></tr></thead>
            <tbody>{r.rows.map((x) => (
              <tr key={x.rank} data-testid="admin-rank-row"><td className="mono">{x.rank}</td><td><b>{x.name}</b><div className="ms">{x.members}</div></td><td><b className="mono">{n(x.final)}</b><span className="ms"> / {x.max}</span></td>
                {r.criteria.map((c) => <td key={c.name} className="mono">{n(x.scores[c.name] ?? null)}</td>)}
                <td className="ms">{x.similarityPct == null ? '—' : `${x.similarityPct}%`}{x.copyingPenaltyPct ? ` (−${x.copyingPenaltyPct}%)` : ''}</td>
                <td>{x.check && <span className="pill r">Check</span>} {x.grievances > 0 && <span className="pill a">Grievance</span>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
