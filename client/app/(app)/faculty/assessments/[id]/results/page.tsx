'use client';
import { VivaPanel } from '@/components/viva-panel';
import { IntegrityPanel } from '@/components/integrity-panel';
import { EvidenceCards } from '@/components/evidence-cards';
import { ReviewDeck } from '@/components/review-deck';
import type { IntegrityReport } from '@projx/shared';
import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { RoleGate } from '@/components/role-gate';
import { Drawer, ErrorCard, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { LINK_STATUS_LABEL, pct, readable, type LinkCheck, OUTCOMES_ENABLED } from '@projx/shared';
import { json, useApi } from '@/lib/hooks';

interface Person { id: string; name: string; roll: string | null }
interface Row { evaluationId: string; rank: number; name: string; members: string[]; people?: Person[]; roll: string | null; final: number; total: number; similarityPct: number | null; penaltyPct: number; latePenaltyPct: number; needsReview: boolean; grievances: number; reevaluating: boolean; approved?: boolean; clean?: boolean; scores: { id: string; name: string; score: number; max: number; red: boolean; adjusted: boolean }[] }
interface Gr { id: string; evaluationId: string; who: string; project: string; criterion: string; text: string; state: 'open' | 'upheld' | 'rejected'; ruling: string | null; createdAt: string }
interface Results {
  id: string; title: string; mode: string; course: string; publishedAt: string | null; truthVersion: number | null; ai: 'offline' | 'gemini' | 'groq'; threshold: number; penalty: number;
  progress: { submitted: number; queued: number; done: number; failed: number; stale: number; replaced?: number; redo?: number };
  queue: { running: number; queued: number; runningAll: number; queuedAll: number; cap: number; autoStartAt: string | null };
  criteria: { name: string; max: number }[]; rows: Row[]; failed: { evaluationId: string; name: string; error: string }[]; grievances: Gr[];
}
type Score = { id: string; name: string; max: number; score: number; scoreA: number; scoreB: number; red: boolean; reasoning: string; evidence: { quote: string; source: string; why?: string }[]; adjusted: number | null; adjustReason: string | null; standard: Record<string, string>; weightPct?: number | null; outcome?: string | null };
type DGr = { id: string; scoreId: string | null; who: string; text: string; state: string; ruling: string | null; clarification: string | null; createdAt?: string };
interface Detail {
  id: string; submissionId?: string; integrity?: IntegrityReport | null; name: string; members: string[]; people?: Person[]; team?: boolean; roll: string | null; final: number; total: number; summary: string | null; truthVersion: number; needsReview?: boolean; version?: number;
  late: { days: number; pct: number } | null; similarityPct: number | null; penaltyPct: number; copyingCleared?: { reason: string } | null; receipt: string; submittedAt: string;
  scores: Score[];
  contributions: { userId: string | null; name: string; parts: string[]; commits: number | null }[];
  similar: { with: string; pct: number; passages: string[] }[];
  grievances: DGr[];
  submission?: { files: { label: string; name: string; size: number; url: string | null }[]; answers: { label: string; kind: string; value: string }[]; read: { source: string; chars: number; text: string }[] };
  copyingRule?: { threshold: number; penaltyPct: number };
  integrityLimits?: { similarityAmberPct: number; similarityRedPct: number; authorshipAmberPct: number; authorshipRedPct: number; citationFlagMin: number };
  linkChecks?: LinkCheck[];
  /** Why this needs a person to look (F-EVAL-12), e.g. INJECTION_ATTEMPT. Never part of the mark. */
  flags?: { code: string; detail: string }[];
  proposal?: { id: string; state: string; note: string | null; final: number | null; total: number | null; error: string | null; scores: { name: string; score: number; max: number; reasoning: string }[] } | null;
  approved?: { at: string; by: string } | null; clean?: boolean;
  split?: { projectPct: number | null; vivaOn: boolean; vivaWeightPct: number; members: { userId: string; name: string; roll: string | null; parts: string[]; commitsPct: number | null; viva: number | null; delta: number; reason: string | null; projectPct: number | null; overallPct: number | null }[] } | null;
  attainment?: { cos: { code: string; statement: string; pct: number }[]; pos: { code: string; title: string; pct: number }[] };
}

type Filter = 'all' | 'check' | 'grievance' | 'late' | 'copying' | 'reeval';
type SortKey = 'rank' | 'final' | 'name' | number; // number = criterion index
const pctOf = (v: number, max: number) => (max ? Math.max(0, Math.min(100, (v / max) * 100)) : 0);
const tone = (p: number) => (p >= 70 ? 'g' : p >= 40 ? 'a' : 'r');
const TONE: Record<string, string> = { g: 'var(--g)', a: 'var(--a)', r: 'var(--r)' };
/** The first sentence of the AI's reasoning, for the one-line view. */
const oneLine = (s: string | null | undefined) => { const t = readable(s ?? ''); const m = t.match(/^.+?[.!?](\s|$)/); const f = (m ? m[0] : t).trim(); return f.length > 170 ? `${f.slice(0, 167)}…` : f; };
const initials = (n: string) => n.replace(/^(Dr|Prof)\.\s+/, '').split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

/** Results for one assessment: a sortable heatmap ranking; clicking a project opens its profile (marks, reasons, team) in a slider. */
export default function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="faculty"><Page id={id} /></RoleGate>;
}

function Page({ id }: { id: string }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data: r, error, loading, reload } = useApi<Results>(`/v1/assessments/${id}/results`);
  const [open, setOpenRaw] = useState<string | null>(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('evaluation'))); // from the "Evaluated" email
  // 12 Dec 2026: a submission opens as its own full page (?evaluation=…), so the browser Back button returns to the ranking.
  const setOpen = (v: string | null) => {
    setOpenRaw(v);
    const u = new URL(window.location.href);
    if (v) u.searchParams.set('evaluation', v); else u.searchParams.delete('evaluation');
    window.history.pushState(null, '', u.toString());
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    const f = () => setOpenRaw(new URLSearchParams(window.location.search).get('evaluation'));
    window.addEventListener('popstate', f); return () => window.removeEventListener('popstate', f);
  }, []);
  const [rule, setRule] = useState<Gr | null>(null);
  const [cell, setCell] = useState<{ row: Row; i: number } | null>(null); // a mark being changed right in the ranking
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'rank', desc: false });
  const running = !!r && r.progress.queued > 0;
  const comparing = !!r && !running && r.rows.some((x) => x.similarityPct == null); // copying check runs after the last project
  useEffect(() => { if (!running && !comparing) return; const t = setInterval(reload, 2500); return () => clearInterval(t); }, [running, comparing, reload]);

  const copying = (x: Row) => x.penaltyPct > 0 || (r ? (x.similarityPct ?? 0) >= r.threshold : false);
  const FILTERS: [Filter, string, (x: Row) => boolean][] = [
    ['all', 'All', () => true], ['check', 'Check', (x) => x.needsReview], ['grievance', 'Grievance', (x) => x.grievances > 0],
    ['late', 'Late', (x) => x.latePenaltyPct > 0], ['copying', 'Copying', copying], ['reeval', 'Re-evaluating', (x) => x.reevaluating],
  ];
  const view = useMemo(() => {
    if (!r) return [];
    const test = FILTERS.find(([k]) => k === filter)![2];
    const needle = q.trim().toLowerCase();
    const rows = r.rows.filter((x) => test(x) && (!needle || [x.name, x.roll ?? '', ...x.members, ...(x.people ?? []).map((p) => p.roll ?? '')].join(' ').toLowerCase().includes(needle)));
    const val = (x: Row): number | string => sort.key === 'rank' ? x.rank : sort.key === 'final' ? x.final : sort.key === 'name' ? x.name.toLowerCase() : (x.scores[sort.key]?.score ?? 0);
    return [...rows].sort((a, b) => { const A = val(a), B = val(b); const c = A < B ? -1 : A > B ? 1 : 0; return sort.desc ? -c : c; });
  }, [r, q, filter, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !r) return <main className="wrap"><Loading /></main>;
  if (error || !r) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const p = r.progress;
  const needEval = p.submitted > p.done || p.stale > 0 || (p.replaced ?? 0) > 0;
  const evalLabel = !p.done ? 'Run AI evaluation'
    : p.replaced && p.stale ? `Re-evaluate ${p.redo} (resubmitted or clarified)`
    : p.replaced ? `Evaluate ${p.replaced} resubmitted`
    : p.stale ? `Re-evaluate ${p.stale} with clarifications` : 'Evaluate new submissions';
  const openG = r.grievances.filter((g) => g.state === 'open');
  const maxTotal = r.criteria.reduce((n, c) => n + c.max, 0);
  // Prev/next in the slider follows what the table shows; a project opened from elsewhere falls back to the full ranking.
  const order = open && view.some((x) => x.evaluationId === open) ? view.map((x) => x.evaluationId) : r.rows.map((x) => x.evaluationId);
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== 'rank' && key !== 'name' }));
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none');
  const arrow = (key: SortKey) => (sort.key === key ? (sort.desc ? ' ↓' : ' ↑') : '');

  async function evaluate() {
    try { const x = await api<{ queued: number }>(`/v1/assessments/${id}/evaluate`, json('POST')); toast(x.queued ? `Evaluating ${x.queued} project${x.queued > 1 ? 's' : ''}` : 'Everything is already evaluated'); reload(); } catch (e) { toast(errText(e)); }
  }
  async function approveClean() {
    const n = r!.rows.filter((x) => x.clean && !x.approved).length;
    if (!await confirm(`Approve the AI marks for ${n} clean project${n === 1 ? '' : 's'}: no Check, no model disagreement, no copying, no open grievance. You can still change any of them.`, `Approve ${n}`)) return;
    try { const x = await api<{ approved: number }>(`/v1/assessments/${id}/results/approve-clean`, json('POST', {})); toast(`Approved ${x.approved} clean project${x.approved === 1 ? '' : 's'}`); reload(); } catch (e) { toast(errText(e)); }
  }
  async function publish() {
    if (!await confirm(`Students will see their marks and the reasons. After this you only review grievances${r!.rows.some((x) => x.needsReview) ? ' — some projects are still marked “Check”' : ''}.`, r!.publishedAt ? 'Publish again' : 'Publish results')) return;
    try { const x = await api<{ published: number }>(`/v1/assessments/${id}/results/publish`, json('POST')); toast(`Results published for ${x.published} project${x.published > 1 ? 's' : ''}`); reload(); } catch (e) { toast(errText(e)); }
  }
  return (
    <main className="wrap">
      {open ? <Profile key={open} assessmentId={id} id={open} order={order} go={setOpen} row={r.rows.find((x) => x.evaluationId === open) ?? null} of={r.rows.length} threshold={r.threshold} onClose={() => setOpen(null)} onChanged={reload} /> : <>
      <Link className="back" href="/faculty/assessments">← Assessments</Link>
      <div className="head">
        <div><h1>{r.title}: results</h1><p className="sub">{r.course} · marking standard v{r.truthVersion ?? 1}{p.stale ? ` · ${p.stale} marked on an earlier version` : ''}{r.ai === 'offline' ? ' · AI offline (no key): stand-in marking' : ''}</p></div>
        <div className="acts">
          <Link className="btn" href={`/faculty/assessments/${id}/students`}>Students</Link>
          <button className="btn" disabled={!r.rows.length} onClick={() => downloadFile(`/v1/assessments/${id}/results/export`, 'projx-ranking.xlsx').then(() => toast('Ranking downloaded')).catch((e) => toast(errText(e)))}>Download Excel</button>
          {/* Accreditation and LMS exports (Phase 1): NBA CO/PO attainment, NAAC 2.6.2/2.6.3, and a Moodle/Canvas grade CSV. */}
          <select className="in" style={{ width: 'auto' }} aria-label="Download a report" value="" disabled={!r.rows.length} data-testid="report-menu" onChange={(e) => {
            const k = e.target.value; e.target.value = '';
            const f: Record<string, [string, string]> = { nba: [`/v1/assessments/${id}/reports/nba`, 'projx-nba.xlsx'], naac: [`/v1/assessments/${id}/reports/naac`, 'projx-naac.xlsx'], lms: [`/v1/assessments/${id}/reports/lms`, 'projx-lms.csv'] };
            if (f[k]) downloadFile(...f[k]).then(() => toast('Report downloaded')).catch((x) => toast(errText(x)));
          }}>
            <option value="">Reports…</option>{OUTCOMES_ENABLED && <option value="nba">NBA CO/PO attainment (Excel)</option>}<option value="naac">NAAC 2.6.2 / 2.6.3 (Excel)</option><option value="lms">LMS grades (CSV)</option>
          </select>
          <Link className="btn" href={`/faculty/assessments/${id}/calibration`}>Viva calibration</Link>
          {/* The one thing to do now is the primary button: evaluate when there is unmarked work, publish when marked and not yet published. */}
          <button className={`btn ${needEval ? 'p' : ''}`} disabled={running || !p.submitted} onClick={evaluate}>{evalLabel}</button>
          {r.rows.some((x) => x.needsReview) && <button className="btn" onClick={() => { setFilter('check'); setOpen(r.rows.find((x) => x.needsReview)!.evaluationId); }}>Review {r.rows.filter((x) => x.needsReview).length} to check</button>}
          {r.rows.some((x) => x.clean && !x.approved) && <button className="btn" data-testid="approve-clean" onClick={approveClean}>Approve all clean ({r.rows.filter((x) => x.clean && !x.approved).length})</button>}
          <button className={`btn ${!needEval && !r.publishedAt ? 'p' : ''}`} disabled={running || comparing || !p.done} onClick={publish}>{r.publishedAt ? 'Publish again' : 'Accept all & publish'}</button>
        </div>
      </div>
      {r.publishedAt && <div className="banner"><span>Published {new Date(r.publishedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Students can see their results and raise grievances.</span></div>}
      <div className="grid g4" data-testid="eval-progress">
        <div className="card stat"><b>{p.submitted}</b><span>Submitted</span></div>
        <div className="card stat"><b>{p.done}</b><span>Evaluated{running ? ` · ${p.queued} in progress` : comparing ? ' · checking for copying' : ''}</span></div>
        <button className="card stat statbtn" onClick={() => setFilter('check')} aria-label="Show projects marked Check"><b className={r.rows.some((x) => x.needsReview) ? 't-r' : ''}>{r.rows.filter((x) => x.needsReview).length}</b><span>To check (models disagree, no evidence, or copying)</span></button>
        <button className="card stat statbtn" onClick={() => setFilter('grievance')} aria-label="Show projects with grievances"><b className={openG.length ? 't-r' : ''}>{openG.length}</b><span>Open grievances</span></button>
      </div>
      <div className="banner" role="status" data-testid="eval-queue"><span>
        {r.queue.autoStartAt && !p.done && !running
          ? <>Each project is evaluated as soon as it is submitted. Anything not marked yet is also swept up at the deadline ({new Date(r.queue.autoStartAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}). You can also run it now.</>
          : <>Evaluating now: <b>{r.queue.running}</b> · in queue: <b>{r.queue.queued}</b> · done: <b>{p.done}</b> of {p.submitted}. At most {r.queue.cap} projects are evaluated at the same time{r.queue.runningAll > r.queue.running || r.queue.queuedAll > r.queue.queued ? ` (across all assessments: ${r.queue.runningAll} running, ${r.queue.queuedAll} waiting)` : ''}.</>}
      </span></div>
      {running && <progress max={p.submitted} value={p.done} style={{ width: '100%' }} aria-label="Evaluation progress" />}

      {openG.length > 0 && (
        <section className="card hcard" data-testid="grievances">
          <h2>Grievances to decide</h2>
          {openG.map((g) => (
            <div key={g.id} className="lrow" data-testid="grievance" style={{ padding: '8px 0', alignItems: 'flex-start' }}>
              <span style={{ flex: 1 }}><b>{g.project}</b> · {g.criterion}{g.who !== g.project ? ` · raised by ${g.who}` : ''}<div className="ms">“{g.text}”</div></span>
              <button className="abtn" onClick={() => setOpen(g.evaluationId)}>See evaluation</button>
              <button className="abtn" onClick={() => setRule(g)}>Decide</button>
            </div>
          ))}
        </section>
      )}

      {r.failed.length > 0 && <div className="banner warn"><span>{r.failed.length} project{r.failed.length > 1 ? 's' : ''} could not be evaluated ({r.failed.map((f) => f.name).join(', ')}). Run the evaluation again to retry.</span></div>}
      {!r.rows.length && !running && <div className="card"><b>No results yet</b><p className="sub">{p.submitted ? 'Run the AI evaluation. Each project is marked on its own against your rubric, its course outcomes, and the project guidelines and syllabus.' : 'Nothing has been submitted yet.'}</p></div>}
      {r.rows.length > 0 && (
        <>
          <div className="rtool">
            <input className="in" type="search" placeholder={`Search ${r.mode === 'team' ? 'team, member' : 'student'} or roll number`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the ranking" />
            <div className="chips" role="group" aria-label="Filter the ranking" data-testid="rank-filter">
              {FILTERS.map(([k, l, t]) => { const n = r.rows.filter(t).length; return (k === 'all' || n > 0 || filter === k) && (
                <button key={k} className={`chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(filter === k ? 'all' : k)}>{l} ({n})</button>
              ); })}
            </div>
            <span className="legend heatlegend"><span><i style={{ background: 'var(--gTint)', borderColor: 'var(--gEdge)' }} />70%+</span><span><i style={{ background: 'var(--aTint)', borderColor: 'var(--aEdge)' }} />40–69%</span><span><i style={{ background: 'var(--rTint)', borderColor: 'var(--rEdge)' }} />below 40%</span><span><i className="dis" />models disagree</span><span>* changed by you</span></span>
          </div>
          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="tbl t2 rank" data-testid="ranking">
              <thead><tr>
                <th aria-sort={ariaSort('rank')}><button className="thb" onClick={() => sortBy('rank')}>#{arrow('rank')}</button></th>
                <th aria-sort={ariaSort('name')}><button className="thb" onClick={() => sortBy('name')}>{r.mode === 'team' ? 'Team' : 'Student'}{arrow('name')}</button></th>
                <th aria-sort={ariaSort('final')}><button className="thb" onClick={() => sortBy('final')}>Final{arrow('final')}</button><div className="ms">/ {maxTotal}</div></th>
                {r.criteria.map((c, i) => <th key={c.name} className="cth" aria-sort={ariaSort(i)}><button className="thb" onClick={() => sortBy(i)}>{c.name}{arrow(i)}</button><div className="ms">/ {c.max}</div></th>)}
                <th title="How much of the text matches another project, and any copying penalty">Copying</th><th />
              </tr></thead>
              <tbody>
                {view.map((x) => (
                  <tr key={x.evaluationId} data-testid="rank-row" className={`rrow ${x.needsReview ? 'lb-r' : ''} ${open === x.evaluationId ? 'on' : ''}`} onClick={() => setOpen(x.evaluationId)}>
                    <td className="mono">{x.rank}</td>
                    <td>
                      <button className="lnk qname" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); setOpen(x.evaluationId); }}>{x.name}</button>
                      <div className="mchips">{r.mode === 'team' ? (x.people ?? x.members.map((n) => ({ id: n, name: n, roll: null }))).map((m) => <span key={m.id} className="mchip" title={m.roll ?? ''}>{m.name}</span>) : <span className="ms">{x.roll}</span>}</div>
                      <div className="pills">{x.needsReview && <span className="pill r">Check</span>}{x.approved && <span className="pill g" data-testid="approved-pill">Approved</span>}{x.grievances > 0 && <span className="pill a">Grievance</span>}{x.latePenaltyPct > 0 && <span className="pill n">Late −{x.latePenaltyPct}%</span>}{x.reevaluating && <span className="pill b">Re-evaluating</span>}</div>
                    </td>
                    <td><b className="mono">{x.final}</b>
                      <span className="sbar fbar"><i style={{ width: `${pctOf(x.final, maxTotal)}%`, background: TONE[tone(pctOf(x.final, maxTotal))] }} /></span>
                      {(x.penaltyPct || x.latePenaltyPct) ? <div className="ms">{x.total} before penalties</div> : null}</td>
                    {x.scores.map((s, i) => (
                      <td key={i} className={`mono heat h-${tone(pctOf(s.score, s.max))} ${s.red ? 'dis' : ''}`} style={{ cursor: 'pointer' }} data-testid="mark-cell"
                        title={`${s.name}: ${s.score}/${s.max}${s.red ? ' · the two models disagree by more than 1 mark' : ''}${s.adjusted ? ' · changed by you' : ''} · click to change`}
                        onClick={(e) => { e.stopPropagation(); setCell({ row: x, i }); }}>{s.score}{s.adjusted ? '*' : ''}</td>
                    ))}
                    <td className={`ms ${x.penaltyPct ? 't-r' : ''}`} title={x.penaltyPct ? `${pct(x.similarityPct)} of this project's text matches another project, so ${x.penaltyPct}% of its marks came off. Open it to clear the penalty.` : 'Share of this project\'s text that matches another project'}>{x.similarityPct == null ? '…' : `${pct(x.similarityPct)} match`}{x.penaltyPct ? <div>−{x.penaltyPct}% marks</div> : null}</td>
                    <td><button className="abtn" onClick={(e) => { e.stopPropagation(); setOpen(x.evaluationId); }}>Why?</button></td>
                  </tr>
                ))}
                {!view.length && <tr><td colSpan={r.criteria.length + 5}><span className="sub">Nothing matches. <button className="lnk" onClick={() => { setQ(''); setFilter('all'); }}>Clear search and filters</button></span></td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {cell && <InlineMark row={cell.row} i={cell.i} onClose={() => setCell(null)} onSaved={() => { setCell(null); reload(); }} />}
      </>}
      {rule && <Rule g={rule} onClose={() => setRule(null)} onDone={(re) => { setRule(null); toast(re ? 'Upheld. The clarification is added and the project is being evaluated again.' : 'Answered. The student was emailed.'); reload(); }} />}
      {node}
    </main>
  );
}

/** One project's profile in the slider: final mark, why it needs a look, who is in it, and every criterion as a bar with a one-line reason. */
/** Titles for the reasons a project is in Check (F-EVAL-12, F-EVAL-16). */
const FLAG_TITLE: Record<string, string> = {
  INJECTION_ATTEMPT: 'Possible attempt to steer the AI marker.', CODE_SIMILAR: 'Code like another project.', WEB_MATCH: 'Text found on the web.',
  REFERENCES_NOT_FOUND: 'References that could not be found.', LOW_AUTHORSHIP: 'Low authorship confidence in the viva.',
};

function Profile({ assessmentId, id, order, go, row, of, threshold, onClose, onChanged }: { assessmentId: string; id: string; order: string[]; go: (id: string) => void; row: Row | null; of: number; threshold: number; onClose: () => void; onChanged: () => unknown }) {
  const toast = useToast();
  const { data: d, setData, reload } = useApi<Detail>(`/v1/evaluations/${id}`);
  const [openC, setOpenC] = useState<Set<string> | null>(null);
  const busyRe = d?.proposal && (d.proposal.state === 'queued' || d.proposal.state === 'running');
  useEffect(() => { if (!busyRe) return; const t = setInterval(reload, 3000); return () => clearInterval(t); }, [busyRe, reload]);
  const at = order.indexOf(id);
  const prev = at > 0 ? order[at - 1] : null, next = at >= 0 && at < order.length - 1 ? order[at + 1] : null;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      if (e.key === 'ArrowLeft' && prev) go(prev); else if (e.key === 'ArrowRight' && next) go(next);
    };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [prev, next, go]);
  // Criteria that need a look open by themselves: models disagree, no quote, or an open grievance on them.
  useEffect(() => {
    if (!d || openC) return;
    setOpenC(new Set(d.scores.filter((s) => s.red || !s.evidence.length || d.grievances.some((g) => g.scoreId === s.id && g.state === 'open')).map((s) => s.id)));
  }, [d, openC]);
  const toggle = (sid: string) => setOpenC((o) => { const n = new Set(o ?? []); if (n.has(sid)) n.delete(sid); else n.add(sid); return n; });

  const max = d ? d.scores.reduce((n, s) => n + s.max, 0) : 0;
  const reasons = d ? [
    d.scores.filter((s) => s.red).length && `Models disagree on ${d.scores.filter((s) => s.red).length} criteri${d.scores.filter((s) => s.red).length === 1 ? 'on' : 'a'}`,
    d.scores.filter((s) => !s.evidence.length).length && `No supporting quote on ${d.scores.filter((s) => !s.evidence.length).length}`,
    (d.similarityPct ?? 0) >= threshold && `${pct(d.similarityPct)} of the text matches another project`,
  ].filter(Boolean) as string[] : [];
  const people: Person[] = d ? (d.people ?? d.members.map((n) => ({ id: n, name: n, roll: null }))) : [];
  const totalCommits = d ? d.contributions.reduce((n, c) => n + (c.commits ?? 0), 0) : 0;
  const contribOf = (p: Person) => d?.contributions.find((c) => c.userId === p.id) ?? d?.contributions.find((c) => c.name === p.name);
  const overall = d ? d.grievances.filter((g) => !g.scoreId || !d.scores.some((s) => s.id === g.scoreId)) : [];
  const changed = (x: Detail) => { setData(x); onChanged(); };

  const nav = (
    <div className="pnav">
      <button className="abtn" disabled={!prev} onClick={() => prev && go(prev)} aria-label="Previous project">‹ Prev</button>
      <span className="ms mono">{at + 1} / {order.length}</span>
      <button className="abtn" disabled={!next} onClick={() => next && go(next)} aria-label="Next project">Next ›</button>
    </div>
  );
  return (
    <div data-testid="submission-page" style={{ maxWidth: 1100, margin: '0 auto' }}>
      <button className="back lnk" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={onClose}>← All results</button>
      <div className="head" style={{ alignItems: 'flex-end' }}>
        <div><h1>{d ? d.name : row?.name ?? 'Project'}</h1>{row && <p className="sub">Rank {row.rank} of {of}{d ? ` · submitted ${new Date(d.submittedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</p>}</div>
        <div className="acts">{d && <Approve d={d} onChanged={changed} />}{nav}</div>
      </div>
      {!d ? <Loading /> : (
        <div className="dcol" style={{ gap: 18 }} data-testid="evaluation">
          {/* Hero: the mark, and the reasons to look closer. */}
          <section className="phero">
            <div className="pmark">
              <b className="mono" style={{ color: TONE[tone(pctOf(d.final, max))] }}>{d.final}</b><span className="ms">/ {max}</span>
            </div>
            <div className="dcol" style={{ gap: 8, flex: 1, minWidth: 0 }}>
              <div className="pbar2" role="img" aria-label={`Final ${d.final} of ${max}${d.total !== d.final ? `, ${d.total} before penalties` : ''}`}>
                {d.total !== d.final && <i className="pre" style={{ width: `${pctOf(d.total, max)}%` }} />}
                <i style={{ width: `${pctOf(d.final, max)}%`, background: TONE[tone(pctOf(d.final, max))] }} />
              </div>
              <div className="pills">
                {d.needsReview || reasons.length ? <span className="pill r">Check</span> : <span className="pill g">Clear</span>}
                {d.approved && <span className="pill g" title={`Approved by ${d.approved.by}`}>Approved</span>}
                {reasons.map((x) => <span key={x} className="pill n">{x}</span>)}
                {d.late && <span className="pill a">{d.late.days} day{d.late.days === 1 ? '' : 's'} late · −{d.late.pct}%</span>}
                {d.penaltyPct > 0 && <span className="pill r" title={`More than ${threshold}% of the text matches another project, so ${d.penaltyPct}% of the marks came off automatically.`}>Copying penalty: −{d.penaltyPct}% of marks</span>}
                {d.grievances.some((g) => g.state === 'open') && <span className="pill a">Open grievance</span>}
              </div>
              {d.total !== d.final && <span className="ms">{d.total} before penalties</span>}
            </div>
          </section>
          <EvidenceCards assessmentId={assessmentId} submissionId={d.submissionId ?? null} copyingPct={d.similarityPct} threshold={d.copyingRule?.threshold ?? threshold} report={d.integrity ?? null} limits={d.integrityLimits} />
          <Reevaluate d={d} evalId={id} onChanged={async (x) => { if (x.id !== id) { await onChanged(); go(x.id); } else { setData(x); onChanged(); } }} />
          {d.flags?.map((f, i) => <div key={i} className="banner warn" role="alert" data-testid="eval-flag"><span><b>{FLAG_TITLE[f.code] ?? f.code}</b> {f.detail} The marks were not changed for this; please check them yourself.</span></div>)}
          {d.summary && <details className="psum"><summary><b>AI summary:</b> {oneLine(d.summary)}</summary><p>{readable(d.summary)}</p></details>}
          <ReviewDeck evalId={id} assessmentId={assessmentId} submissionId={d.submissionId ?? null} scores={d.scores} onChanged={(x) => changed(x as Detail)} />

          {/* Who: team or student profile for this project. */}
          <section className="dcol" style={{ gap: 10 }} data-testid="profile">
            <div className="ch"><h3 style={{ margin: 0 }}>{d.team || people.length > 1 ? `Team · ${people.length} member${people.length === 1 ? '' : 's'}` : 'Student'}</h3>
              <span className="ms">Version {d.version ?? 1} · receipt <span className="mono">{d.receipt}</span> · source of truth v{d.truthVersion}</span></div>
            <div className="mgrid">
              {people.map((p) => {
                const c = contribOf(p);
                return (
                  <div key={p.id} className="mcard" data-testid="member">
                    <div className="ch" style={{ justifyContent: 'flex-start', gap: 10 }}><span className="pav">{initials(p.name)}</span><span><b>{p.name}</b>{p.roll && <div className="ms mono">{p.roll}</div>}</span></div>
                    {c && c.parts.length > 0 ? <div className="mchips">{c.parts.map((x) => <span key={x} className="mchip">{x}</span>)}</div> : <span className="ms">No parts claimed</span>}
                    {c?.commits != null && (
                      <div title={`${c.commits} of ${totalCommits} commits`}>
                        <div className="ch"><span className="ms">Commits</span><span className="ms mono">{c.commits}{totalCommits ? ` · ${Math.round((c.commits / totalCommits) * 100)}%` : ''}</span></div>
                        <span className="sbar"><i style={{ width: `${totalCommits ? (c.commits / totalCommits) * 100 : 0}%`, background: 'var(--b)' }} /></span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {d.split && d.split.members.length > 1 && <TeamSplit evalId={id} split={d.split} onChanged={changed} />}

          {/* What was submitted: the files, the answers, and exactly the text the AI read (the basis of every mark). */}
          {d.submission && (
            <section className="dcol" style={{ gap: 8 }} data-testid="submitted">
              <h3 style={{ margin: 0 }}>What was submitted</h3>
              {d.submission.files.map((f, i) => (
                <div key={i} className="lrow" style={{ padding: '6px 0' }}><span style={{ flex: 1 }}><b>{f.name}</b> <span className="ms">· {f.label} · {(f.size / 1024 / 1024).toFixed(1)} MB</span></span>
                  {f.url && <a className="abtn" href={f.url} target="_blank" rel="noreferrer">Download</a>}</div>
              ))}
              {d.submission.answers.map((x, i) => <div key={i} className="ms"><b>{x.label}:</b> {x.kind === 'url' || x.kind === 'repo' ? <a className="lnk" href={x.value} target="_blank" rel="noreferrer">{x.value}</a> : x.value.slice(0, 300)}</div>)}
              {d.submission.read.length > 0 && <details><summary className="ms">Text the AI read ({d.submission.read.reduce((n, x) => n + x.chars, 0).toLocaleString('en-IN')} characters from {d.submission.read.length} part{d.submission.read.length === 1 ? '' : 's'})</summary>
                {d.submission.read.map((x, i) => <details key={i} style={{ marginTop: 6 }}><summary className="ms"><b>{x.source}</b> · {x.chars.toLocaleString('en-IN')} characters</summary>
                  <pre className="ms" style={{ whiteSpace: 'pre-wrap', maxHeight: 280, overflow: 'auto', background: 'var(--s2)', padding: 10, borderRadius: 8 }}>{x.text}</pre></details>)}</details>}
            </section>
          )}

          {/* Links the project submitted, tested before marking (GitHub, n8n, apps). */}
          {(d.linkChecks?.length ?? 0) > 0 && (
            <section className="dcol" style={{ gap: 6 }} data-testid="link-checks">
              <h3 style={{ margin: 0 }}>Links tested</h3>
              {d.linkChecks!.map((l, i) => (
                <div key={i} className="lrow" style={{ padding: '6px 0', alignItems: 'flex-start' }}>
                  <span className={`pill ${l.status === 'passed' ? 'g' : l.status === 'failed' ? 'r' : 'n'}`}>{LINK_STATUS_LABEL[l.status]}</span>
                  <span style={{ flex: 1, minWidth: 0 }}><a className="lnk" href={l.url} target="_blank" rel="noreferrer" style={{ wordBreak: 'break-all' }}>{l.url}</a><div className="ms">{l.kind === 'github' ? 'GitHub' : l.kind === 'n8n' ? 'n8n' : 'Link'} · {l.detail}</div>
                    {l.output && <details className="ms"><summary>What it returned</summary><pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{l.output}</pre></details>}</span>
                </div>
              ))}
            </section>
          )}

          {d.submissionId && <VivaPanel assessmentId={assessmentId} submissionId={d.submissionId} />}
          <IntegrityPanel report={d.integrity ?? null} copyingPct={d.similarityPct} threshold={d.copyingRule?.threshold ?? 30} />

          {/* Marks by criterion: bar + Model A/B on the same scale + one-line reason; details on demand. */}
          <section className="dcol" style={{ gap: 8 }}>
            <div className="ch"><h3 style={{ margin: 0 }}>Marks by criterion</h3>
              <span className="legend"><span><i style={{ background: 'var(--g)' }} />Final mark</span><span><i className="dotk a" />Model A</span><span><i className="dotk b" />Model B</span>
                <button className="abtn" onClick={() => setOpenC(openC && openC.size === d.scores.length ? new Set() : new Set(d.scores.map((s) => s.id)))}>{openC && openC.size === d.scores.length ? 'Collapse all' : 'Expand all'}</button></span></div>
            {d.scores.map((s) => (
              <Criterion key={s.id} s={s} evalId={id} open={!!openC?.has(s.id)} toggle={() => toggle(s.id)} grievances={d.grievances.filter((g) => g.scoreId === s.id)}
                onChanged={changed} onRuled={(re) => { toast(re ? 'Upheld. The clarification is added and the project is being evaluated again.' : 'Answered. The student was emailed.'); reload(); onChanged(); }} />
            ))}
          </section>

          <section className="dcol" style={{ gap: 4 }} data-testid="copying">
            <h3 style={{ margin: 0 }}>Copying and plagiarism check</h3>
            <span className="ms">Every project is compared with every other one in this assessment (8-word passages, starter files excluded). Above {d.copyingRule?.threshold ?? threshold}% matching text, {d.copyingRule?.penaltyPct ?? 0}% comes off the total automatically and you get an alert.</span>
            {!d.similar.length && <span className="pill g" style={{ alignSelf: 'flex-start' }}>No matching text found</span>}
            {(d.penaltyPct > 0 || d.copyingCleared) && <CopyingDecision d={d} evalId={id} onChanged={(x) => { setData(x); onChanged(); }} />}
          </section>
          {d.similar.length > 0 && (
            <section className="dcol" style={{ gap: 8 }}><h3 style={{ margin: 0 }}>Matching text in other projects</h3>
              {d.similar.map((m, i) => (
                <details key={i} className="simrow">
                  <summary><span className="sname">{m.with}</span><span className="sbar sim"><i style={{ width: `${m.pct}%`, background: m.pct >= threshold ? 'var(--r)' : 'var(--a)' }} /></span><b className="mono">{pct(m.pct)}</b></summary>
                  {m.passages.slice(0, 3).map((x, j) => <blockquote key={j} className="quote">…{x}…</blockquote>)}
                </details>
              ))}
            </section>
          )}
          {overall.length > 0 && (
            <section className="dcol" style={{ gap: 8 }}><h3 style={{ margin: 0 }}>Grievances on the whole project</h3>
              {overall.map((g) => <GrievanceItem key={g.id} g={g} onRuled={(re) => { toast(re ? 'Upheld. The project is being evaluated again.' : 'Answered. The student was emailed.'); reload(); onChanged(); }} />)}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function Criterion({ s, evalId, open, toggle, grievances, onChanged, onRuled }: { s: Score; evalId: string; open: boolean; toggle: () => void; grievances: DGr[]; onChanged: (d: Detail) => void; onRuled: (reevaluated: boolean) => void }) {
  const [edit, setEdit] = useState(false);
  const mark = s.adjusted ?? s.score;
  const p = pctOf(mark, s.max);
  const openG = grievances.filter((g) => g.state === 'open').length;
  return (
    <section className={`crit ${open ? 'open' : ''} ${s.red ? 'dis' : ''}`} data-testid="score">
      <button className="crow" onClick={toggle} aria-expanded={open}>
        <span className="cname"><b>{s.name}</b>{(s.weightPct != null || (OUTCOMES_ENABLED && s.outcome)) && <span className="ms mono"> {[s.weightPct != null ? `${s.weightPct}%` : '', OUTCOMES_ENABLED ? s.outcome ?? '' : ''].filter(Boolean).join(' · ')}</span>}<span className="ms">{oneLine(s.reasoning) || 'No reason given.'}</span></span>
        <span className="ctrack" aria-hidden>
          <i className="cfill" style={{ width: `${p}%`, background: TONE[tone(p)] }} />
          <i className="cdot a" style={{ left: `${pctOf(s.scoreA, s.max)}%` }} title={`Model A ${s.scoreA}`} />
          <i className="cdot b" style={{ left: `${pctOf(s.scoreB, s.max)}%` }} title={`Model B ${s.scoreB}`} />
        </span>
        <span className="cval"><b className="mono">{mark}</b><span className="ms">/ {s.max}</span></span>
        <span className="cflags">
          {s.red && <span className="pill r" title="The two models differ by more than 1 mark">A {s.scoreA} · B {s.scoreB}</span>}
          {!s.red && <span className="ms mono" title="Model A and Model B">A {s.scoreA} · B {s.scoreB}</span>}
          {!s.evidence.length && <span className="pill a">No quote</span>}
          {s.adjusted != null && <span className="pill b">Changed</span>}
          {openG > 0 && <span className="pill a">Grievance</span>}
        </span>
        <span className="chev" aria-hidden>▾</span>
      </button>
      {open && (
        <div className="cbody">
          <p style={{ margin: 0 }}>{readable(s.reasoning)}</p>
          {s.evidence.length ? s.evidence.map((e, i) => <blockquote key={i} className="quote">“{readable(e.quote)}”<cite>{e.source}</cite>{e.why && <div className="ms" data-testid="evidence-why" style={{ marginTop: 4 }}>{e.why}</div>}</blockquote>)
            : <div className="ms t-r">No quote from the project supports this mark.</div>}
          <div className="ms">Model A gave {s.scoreA}, Model B gave {s.scoreB}{s.red ? `: they differ by ${Math.abs(s.scoreA - s.scoreB)} marks, so this needs your eye.` : '. The mark is their average.'}</div>
          {s.adjusted != null && <div className="ms">You changed this from {s.score}: {s.adjustReason}</div>}
          <details className="ms"><summary>Your standard for this criterion</summary>{Object.entries(s.standard).filter(([, v]) => v).map(([k, v]) => <div key={k}><b>{k}:</b> {v}</div>)}</details>
          {grievances.map((g) => <GrievanceItem key={g.id} g={g} onRuled={onRuled} />)}
          {edit ? <AdjustForm s={s} evalId={evalId} onCancel={() => setEdit(false)} onSaved={(d) => { setEdit(false); onChanged(d); }} />
            : <div><button className="abtn" onClick={() => setEdit(true)}>Change mark</button></div>}
        </div>
      )}
    </section>
  );
}

/** Change a criterion mark right where its reasons are. The reason is shown to the student; audited on the server. */
function AdjustForm({ s, evalId, onCancel, onSaved }: { s: Score; evalId: string; onCancel: () => void; onSaved: (d: Detail) => void }) {
  const toast = useToast();
  const [score, setScore] = useState(String(s.adjusted ?? s.score));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(v: number | null, why: string) {
    setBusy(true);
    try { const d = await api<Detail>(`/v1/evaluations/${evalId}/scores/${s.id}`, json('POST', { score: v, reason: why })); toast('Mark changed'); onSaved(d); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  return (
    <div className="iform" data-testid="adjust-form">
      <div className="ch" style={{ gap: 10, alignItems: 'flex-end' }}>
        <div><label className="lbl" htmlFor={`adj-${s.id}`}>Mark (out of {s.max})</label>
          <input id={`adj-${s.id}`} className="in mono" style={{ width: 110 }} type="number" step={0.5} min={0} max={s.max} value={score} onChange={(e) => setScore(e.target.value)} /></div>
        <div style={{ flex: 1 }}><label className="lbl" htmlFor={`why-${s.id}`}>Why? (the student sees this)</label>
          <input id={`why-${s.id}`} className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      </div>
      <div className="acts">{s.adjusted != null && <button className="btn" disabled={busy} onClick={() => save(null, reason.trim() || 'Back to the AI mark')}>Use the AI mark</button>}
        <button className="btn" onClick={onCancel}>Cancel</button><button className="btn p" disabled={busy || reason.trim().length < 5 || score === ''} onClick={() => save(Number(score), reason.trim())}>Save</button></div>
    </div>
  );
}

/** A grievance shown next to what it is about, decided inline. */
function GrievanceItem({ g, onRuled }: { g: DGr; onRuled: (reevaluated: boolean) => void }) {
  const [deciding, setDeciding] = useState(false);
  return (
    <div className={`gitem ${g.state}`} data-testid="profile-grievance">
      <div className="ch"><span><b>{g.who}</b> <span className="ms">{g.createdAt ? `· ${new Date(g.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</span></span>
        <span className={`pill ${g.state === 'open' ? 'a' : g.state === 'upheld' ? 'g' : 'n'}`}>{g.state}</span></div>
      <p style={{ margin: '4px 0 0' }}>“{g.text}”</p>
      {g.ruling && <div className="ms">Your answer: {g.ruling}</div>}
      {g.clarification && <div className="ms">Clarification added: {g.clarification}</div>}
      {g.state === 'open' && (deciding ? <RuleForm gid={g.id} onCancel={() => setDeciding(false)} onDone={(re) => { setDeciding(false); onRuled(re); }} />
        : <button className="abtn" style={{ marginTop: 6 }} onClick={() => setDeciding(true)}>Decide here</button>)}
    </div>
  );
}

function RuleForm({ gid, onCancel, onDone }: { gid: string; onCancel: () => void; onDone: (reevaluated: boolean) => void }) {
  const toast = useToast();
  const [uphold, setUphold] = useState(true);
  const [ruling, setRuling] = useState('');
  const [clar, setClar] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try { const r = await api<{ reevaluated: boolean }>(`/v1/grievances/${gid}/rule`, json('POST', { uphold, ruling, clarification: uphold ? clar : undefined })); onDone(r.reevaluated); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  return (
    <div className="iform">
      <div className="seg" role="radiogroup" aria-label="Decision">
        <button role="radio" aria-checked={uphold} className={uphold ? 'on' : ''} onClick={() => setUphold(true)}>Uphold</button>
        <button role="radio" aria-checked={!uphold} className={!uphold ? 'on' : ''} onClick={() => setUphold(false)}>Don’t uphold</button>
      </div>
      <label className="lbl" htmlFor={`rl-${gid}`}>Your answer to the student</label>
      <textarea id={`rl-${gid}`} className="in" rows={2} value={ruling} onChange={(e) => setRuling(e.target.value)} />
      {uphold && <><label className="lbl" htmlFor={`cl-${gid}`}>Clarification for the AI</label>
        <textarea id={`cl-${gid}`} className="in" rows={2} placeholder="e.g. Citations listed in an appendix count as citing sources." value={clar} onChange={(e) => setClar(e.target.value)} />
        <p className="ms" style={{ margin: 0 }}>Added to your source of truth; this project is evaluated again with it.</p></>}
      <div className="acts"><button className="btn" onClick={onCancel}>Cancel</button><button className="btn p" disabled={busy || ruling.trim().length < 5 || (uphold && clar.trim().length < 5)} onClick={send}>Send decision</button></div>
    </div>
  );
}

function Rule({ g, onClose, onDone }: { g: Gr; onClose: () => void; onDone: (reevaluated: boolean) => void }) {
  return (
    <Modal title="Decide this grievance" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}><b>{g.who}</b> on {g.criterion} ({g.project}): “{g.text}”</p>
      <RuleForm gid={g.id} onCancel={onClose} onDone={onDone} />
    </Modal>
  );
}

/** Change one criterion mark straight from the ranking (the reason is shown to the student and teaches the AI). */
function InlineMark({ row, i, onClose, onSaved }: { row: Row; i: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const s = row.scores[i]!;
  const [score, setScore] = useState(String(s.score));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(score);
  const ok = score !== '' && n >= 0 && n <= s.max && reason.trim().length >= 5;
  async function save() {
    setBusy(true);
    try { await api(`/v1/evaluations/${row.evaluationId}/scores/${s.id}`, json('POST', { score: n, reason: reason.trim() })); toast(`${s.name}: ${s.score} → ${n}`); onSaved(); }
    catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  return (
    <Modal title={`${row.name} · ${s.name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (ok) save(); }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="inline-mark">
        <label className="lbl" htmlFor="im-score">New mark (out of {s.max}; the AI gave {s.score})</label>
        <input id="im-score" className="in mono" type="number" step={0.25} min={0} max={s.max} value={score} onChange={(e) => setScore(e.target.value)} autoFocus />
        <label className="lbl" htmlFor="im-reason">Why (shown to the student; the AI learns from it)</label>
        <textarea id="im-reason" className="in" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The demo video shows the approval step working end to end." />
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={!ok || busy}>{busy ? 'Saving…' : 'Change mark'}</button></div>
      </form>
    </Modal>
  );
}

/**
 * Re-evaluate this project with a comment (5 Dec 2026): the AI marks the whole project again with the note; the new
 * marks wait beside the old ones until faculty keep one.
 */
/** Faculty decide on the automatic copying penalty: clear it with a reason (e.g. allowed shared code), or put it back. */
function CopyingDecision({ d, evalId, onChanged }: { d: Detail; evalId: string; onChanged: (x: Detail) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(clear: boolean) {
    setBusy(true);
    try { onChanged(await api<Detail>(`/v1/evaluations/${evalId}/copying`, json('POST', { clear, reason }))); toast(clear ? 'Copying penalty cleared' : 'Copying penalty put back'); setOpen(false); setReason(''); }
    catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  if (d.copyingCleared) return (
    <div className="lrow" data-testid="copying-cleared" style={{ gap: 8 }}><span className="pill g">Penalty cleared by faculty</span><span className="ms" style={{ flex: 1 }}>“{d.copyingCleared.reason}”</span>
      <button className="abtn" disabled={busy} onClick={() => send(false)}>Put penalty back</button></div>
  );
  if (!open) return <button className="btn sm" style={{ alignSelf: 'flex-start' }} data-testid="copying-clear" onClick={() => setOpen(true)}>Clear the −{d.penaltyPct}% penalty…</button>;
  return (
    <form className="dcol" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); send(true); }}>
      <textarea className="in" rows={2} aria-label="Why clear the copying penalty" placeholder="Why? e.g. both used the starter code we gave out" value={reason} onChange={(e) => setReason(e.target.value)} />
      <div style={{ display: 'flex', gap: 8 }}><button className="btn sm" disabled={busy || reason.trim().length < 5}>Clear penalty</button><button type="button" className="abtn" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

function Reevaluate({ d, evalId, onChanged }: { d: Detail; evalId: string; onChanged: (x: Detail) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const p = d.proposal;
  async function run(path: string, body: unknown, done: string) {
    setBusy(true);
    try { onChanged(await api<Detail>(path, json('POST', body))); toast(done); setOpen(false); setNote(''); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  if (p && p.state !== 'done') return (
    <section className="banner" data-testid="reeval-running"><span>{p.state === 'failed' ? `Re-evaluation failed: ${p.error ?? 'try again'}.` : 'Re-evaluating with your comment… this takes a minute or two.'} <span className="ms">“{p.note}”</span></span></section>
  );
  if (p) return (
    <section className="card" data-testid="reeval-compare" style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--s2)' }}>
      <div className="ch"><b>Re-evaluation ready</b><span className="ms">Your comment: “{p.note}”</span></div>
      <table className="tbl"><thead><tr><th>Criterion</th><th style={{ textAlign: 'right' }}>Now</th><th style={{ textAlign: 'right' }}>New</th></tr></thead>
        <tbody>{p.scores.map((n, i) => { const o = d.scores.find((x) => x.name === n.name); const old = o ? (o.adjusted ?? o.score) : null; return (
          <tr key={i} title={n.reasoning}><td>{n.name}<div className="ms">{n.reasoning.slice(0, 160)}{n.reasoning.length > 160 ? '…' : ''}</div></td>
            <td className="mono" style={{ textAlign: 'right' }}>{old ?? '–'}</td><td className={`mono ${old != null && n.score !== old ? (n.score > old ? 't-g' : 't-r') : ''}`} style={{ textAlign: 'right' }}>{n.score} / {n.max}</td></tr>); })}
          <tr><td><b>Total</b></td><td className="mono" style={{ textAlign: 'right' }}><b>{d.final}</b></td><td className="mono" style={{ textAlign: 'right' }}><b>{p.final}</b></td></tr></tbody></table>
      <div className="acts" style={{ margin: 0 }}>
        <button className="btn" disabled={busy} onClick={() => run(`/v1/evaluations/${p.id}/keep`, { use: 'old' }, 'Kept the current marks')}>Keep current</button>
        <button className="btn p" disabled={busy} onClick={() => run(`/v1/evaluations/${p.id}/keep`, { use: 'new' }, 'New marks kept')}>Keep new marks</button>
      </div>
    </section>
  );
  return open ? (
    <section className="card" data-testid="reeval-form" style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--s2)' }}>
      <label className="lbl" htmlFor="re-note">What should the AI look at again?</label>
      <textarea id="re-note" className="in" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The n8n workflow screenshots on pages 6–9 show the approval step; mark Quality of Outcome with those in mind." autoFocus />
      <span className="ms">The AI marks the whole project again with your comment. You then compare and keep the new marks or the current ones.</span>
      <div className="acts" style={{ margin: 0 }}><button className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn p" disabled={busy || note.trim().length < 5} onClick={() => run(`/v1/evaluations/${evalId}/reevaluate`, { note: note.trim() }, 'Re-evaluating with your comment')}>Re-evaluate</button></div>
    </section>
  ) : <div><button className="abtn" onClick={() => setOpen(true)} data-testid="reeval-open">Re-evaluate with a comment</button></div>;
}

/** Approve this project's marks (or take the approval back). Changing a mark later clears it. */
function Approve({ d, onChanged }: { d: Detail; onChanged: (x: Detail) => void }) {
  const toast = useToast();
  async function go(approve: boolean) {
    try { onChanged(await api<Detail>(`/v1/evaluations/${d.id}/approve`, json('POST', { approve }))); toast(approve ? 'Marks approved' : 'Approval removed'); } catch (e) { toast(errText(e)); }
  }
  return d.approved ? <button className="btn" data-testid="unapprove" onClick={() => go(false)}>✓ Approved · undo</button> : <button className="btn p" data-testid="approve" onClick={() => go(true)}>Approve marks</button>;
}

/**
 * Team split (Phase 1): the project mark is shared, and faculty can move one member up or down from it
 * (with a reason the student sees), using their parts, commits and viva.
 */
function TeamSplit({ evalId, split, onChanged }: { evalId: string; split: NonNullable<Detail['split']>; onChanged: (x: Detail) => void }) {
  const toast = useToast();
  const [edit, setEdit] = useState<{ userId: string; delta: string; reason: string } | null>(null);
  async function save() {
    if (!edit) return;
    try { onChanged(await api<Detail>(`/v1/evaluations/${evalId}/members/${edit.userId}`, json('POST', { delta: Number(edit.delta) || 0, reason: edit.reason.trim() }))); toast('Member mark saved'); setEdit(null); } catch (e) { toast(errText(e)); }
  }
  return (
    <section className="card" style={{ padding: 16 }} data-testid="team-split">
      <div className="ch"><h3 style={{ margin: 0 }}>Score per team member</h3><span className="ms">Shared project mark {split.projectPct ?? '–'}%{split.vivaOn ? ` · viva counts ${split.vivaWeightPct}%` : ''}</span></div>
      <p className="ms" style={{ margin: '6px 0 10px' }}>Everyone starts from the shared project mark. Move a member up or down when their part, commits or viva show a different share of the work; they see your reason.</p>
      <table className="tbl">
        <thead><tr><th>Member</th><th>Parts</th><th>Commits</th>{split.vivaOn && <th>Viva</th>}<th>Change</th><th>Project</th><th>Overall</th><th /></tr></thead>
        <tbody>
          {split.members.map((m) => (
            <tr key={m.userId} data-testid="split-row">
              <td><b>{m.name}</b>{m.roll && <div className="ms mono">{m.roll}</div>}</td>
              <td className="ms">{m.parts.join(', ') || '–'}</td>
              <td className="mono">{m.commitsPct != null ? `${m.commitsPct}%` : '–'}</td>
              {split.vivaOn && <td className="mono">{m.viva != null ? `${m.viva}/10` : '–'}</td>}
              <td className="mono" title={m.reason ?? ''}>{m.delta ? `${m.delta > 0 ? '+' : ''}${m.delta}` : '0'}</td>
              <td className="mono">{m.projectPct ?? '–'}%</td>
              <td className="mono"><b>{m.overallPct ?? '–'}%</b></td>
              <td><button className="abtn" data-testid="split-edit" onClick={() => setEdit({ userId: m.userId, delta: String(m.delta || ''), reason: m.reason ?? '' })}>Adjust</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit && (
        <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }} data-testid="split-form">
          <input className="in mono" style={{ width: 110 }} type="number" min={-50} max={50} placeholder="± points" aria-label="Change in percentage points" value={edit.delta} onChange={(e) => setEdit({ ...edit, delta: e.target.value })} />
          <input className="in" style={{ flex: 1, minWidth: 240 }} placeholder="Why (the student sees this)" aria-label="Reason" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} />
          <button className="btn p" data-testid="split-save" onClick={save}>Save</button><button className="btn" onClick={() => setEdit(null)}>Cancel</button>
        </div>
      )}
    </section>
  );
}
