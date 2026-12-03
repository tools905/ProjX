'use client';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { RoleGate } from '@/components/role-gate';
import { Drawer, ErrorCard, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { json, useApi } from '@/lib/hooks';

interface Row { evaluationId: string; rank: number; name: string; members: string[]; roll: string | null; final: number; total: number; similarityPct: number | null; penaltyPct: number; latePenaltyPct: number; needsReview: boolean; grievances: number; reevaluating: boolean; scores: { name: string; score: number; max: number; red: boolean; adjusted: boolean }[] }
interface Gr { id: string; evaluationId: string; who: string; project: string; criterion: string; text: string; state: 'open' | 'upheld' | 'rejected'; ruling: string | null; createdAt: string }
interface Results {
  id: string; title: string; mode: string; course: string; publishedAt: string | null; truthVersion: number | null; ai: 'offline' | 'gemini'; threshold: number; penalty: number;
  progress: { submitted: number; queued: number; done: number; failed: number; stale: number };
  queue: { running: number; queued: number; runningAll: number; queuedAll: number; cap: number; autoStartAt: string | null };
  criteria: { name: string; max: number }[]; rows: Row[]; failed: { evaluationId: string; name: string; error: string }[]; grievances: Gr[];
}
interface Detail {
  id: string; name: string; members: string[]; final: number; total: number; summary: string | null; truthVersion: number; late: { days: number; pct: number } | null; similarityPct: number | null; penaltyPct: number; receipt: string; submittedAt: string;
  scores: { id: string; name: string; max: number; score: number; scoreA: number; scoreB: number; red: boolean; reasoning: string; evidence: { quote: string; source: string }[]; adjusted: number | null; adjustReason: string | null; standard: Record<string, string> }[];
  contributions: { userId: string | null; name: string; parts: string[]; commits: number | null }[];
  similar: { with: string; pct: number; passages: string[] }[];
  grievances: { id: string; scoreId: string | null; who: string; text: string; state: string; ruling: string | null; clarification: string | null }[];
}

/** Results for one assessment: ranked by the AI's marks against the faculty's source of truth, with reasons. */
export default function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="faculty"><Page id={id} /></RoleGate>;
}

function Page({ id }: { id: string }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data: r, error, loading, reload } = useApi<Results>(`/v1/assessments/${id}/results`);
  const [open, setOpen] = useState<string | null>(null);
  const [rule, setRule] = useState<Gr | null>(null);
  const running = !!r && r.progress.queued > 0;
  const comparing = !!r && !running && r.rows.some((x) => x.similarityPct == null); // copying check runs after the last project
  useEffect(() => { if (!running && !comparing) return; const t = setInterval(reload, 2500); return () => clearInterval(t); }, [running, comparing, reload]);
  if (loading && !r) return <main className="wrap"><Loading /></main>;
  if (error || !r) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const p = r.progress;
  const needEval = p.submitted > p.done || p.stale > 0;
  const openG = r.grievances.filter((g) => g.state === 'open');
  async function evaluate() {
    try { const x = await api<{ queued: number }>(`/v1/assessments/${id}/evaluate`, json('POST')); toast(x.queued ? `Evaluating ${x.queued} project${x.queued > 1 ? 's' : ''}` : 'Everything is already evaluated'); reload(); } catch (e) { toast(errText(e)); }
  }
  async function publish() {
    if (!await confirm(`Students will see their marks and the reasons. After this you only review grievances${r!.rows.some((x) => x.needsReview) ? ' — some projects are still marked “Check”' : ''}.`, r!.publishedAt ? 'Publish again' : 'Publish results')) return;
    try { const x = await api<{ published: number }>(`/v1/assessments/${id}/results/publish`, json('POST')); toast(`Results published for ${x.published} project${x.published > 1 ? 's' : ''}`); reload(); } catch (e) { toast(errText(e)); }
  }
  return (
    <main className="wrap">
      <Link className="back" href="/faculty/assessments">← Assessments</Link>
      <div className="head">
        <div><h1>{r.title}: results</h1><p className="sub">{r.course} · marked against your source of truth v{r.truthVersion ?? 1}{r.ai === 'offline' ? ' · AI offline (no key): stand-in marking' : ''}</p></div>
        <div className="acts">
          <Link className="btn" href={`/faculty/assessments/${id}/students`}>Students</Link>
          <button className="btn" disabled={!r.rows.length} onClick={() => downloadFile(`/v1/assessments/${id}/results/export`, 'projx-ranking.xlsx').then(() => toast('Ranking downloaded')).catch((e) => toast(errText(e)))}>Download Excel</button>
          {/* The one thing to do now is the primary button: evaluate when there is unmarked work, publish when marked and not yet published. */}
          <button className={`btn ${needEval ? 'p' : ''}`} disabled={running || !p.submitted} onClick={evaluate}>{p.done ? (p.stale ? `Re-evaluate ${p.stale} with clarifications` : 'Evaluate new submissions') : 'Run AI evaluation'}</button>
          <button className={`btn ${!needEval && !r.publishedAt ? 'p' : ''}`} disabled={running || comparing || !p.done} onClick={publish}>{r.publishedAt ? 'Publish again' : 'Publish results'}</button>
        </div>
      </div>
      {r.publishedAt && <div className="banner"><span>Published {new Date(r.publishedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Students can see their results and raise grievances.</span></div>}
      <div className="grid g4" data-testid="eval-progress">
        <div className="card stat"><b>{p.submitted}</b><span>Submitted</span></div>
        <div className="card stat"><b>{p.done}</b><span>Evaluated{running ? ` · ${p.queued} in progress` : comparing ? ' · checking for copying' : ''}</span></div>
        <div className="card stat"><b className={r.rows.some((x) => x.needsReview) ? 't-r' : ''}>{r.rows.filter((x) => x.needsReview).length}</b><span>To check (models disagree, no evidence, or copying)</span></div>
        <div className="card stat"><b className={openG.length ? 't-r' : ''}>{openG.length}</b><span>Open grievances</span></div>
      </div>
      <div className="banner" role="status" data-testid="eval-queue"><span>
        {r.queue.autoStartAt && !p.done && !running
          ? <>AI evaluation starts automatically at the deadline ({new Date(r.queue.autoStartAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}) for every submitted project. You can also run it now.</>
          : <>Evaluating now: <b>{r.queue.running}</b> · in queue: <b>{r.queue.queued}</b> · done: <b>{p.done}</b> of {p.submitted}. At most {r.queue.cap} projects are evaluated at the same time{r.queue.runningAll > r.queue.running || r.queue.queuedAll > r.queue.queued ? ` (across all assessments: ${r.queue.runningAll} running, ${r.queue.queuedAll} waiting)` : ''}.</>}
      </span></div>
      {running && <progress max={p.submitted} value={p.done} style={{ width: '100%' }} aria-label="Evaluation progress" />}

      {openG.length > 0 && (
        <section className="card hcard" data-testid="grievances">
          <h2>Grievances to decide</h2>
          {openG.map((g) => (
            <div key={g.id} className="lrow" data-testid="grievance" style={{ padding: '8px 0', alignItems: 'flex-start' }}>
              <span style={{ flex: 1 }}><b>{g.project}</b> · {g.criterion} · {g.who}<div className="ms">“{g.text}”</div></span>
              <button className="abtn" onClick={() => setOpen(g.evaluationId)}>See evaluation</button>
              <button className="abtn" onClick={() => setRule(g)}>Decide</button>
            </div>
          ))}
        </section>
      )}

      {r.failed.length > 0 && <div className="banner warn"><span>{r.failed.length} project{r.failed.length > 1 ? 's' : ''} could not be evaluated ({r.failed.map((f) => f.name).join(', ')}). Run the evaluation again to retry.</span></div>}
      {!r.rows.length && !running && <div className="card"><b>No results yet</b><p className="sub">{p.submitted ? 'Run the AI evaluation. Each project is marked on its own against what you wrote under “How you’ll judge it”.' : 'Nothing has been submitted yet.'}</p></div>}
      {r.rows.length > 0 && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="tbl t2" data-testid="ranking">
            <thead><tr><th>#</th><th>{r.mode === 'team' ? 'Team' : 'Student'}</th><th>Final</th>{r.criteria.map((c) => <th key={c.name} title={c.name}>{c.name.length > 14 ? `${c.name.slice(0, 13)}…` : c.name}<div className="ms">/ {c.max}</div></th>)}<th>Copying</th><th /></tr></thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.evaluationId} data-testid="rank-row" className={x.needsReview ? 'lb-r' : ''}>
                  <td className="mono">{x.rank}</td>
                  <td><button className="lnk qname" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={() => setOpen(x.evaluationId)}>{x.name}</button>
                    <div className="ms">{r.mode === 'team' ? x.members.join(', ') : x.roll}</div>
                    {x.needsReview && <span className="pill r">Check</span>} {x.grievances > 0 && <span className="pill a">Grievance</span>} {x.reevaluating && <span className="pill b">Re-evaluating</span>}</td>
                  <td><b className="mono">{x.final}</b>{(x.penaltyPct || x.latePenaltyPct) ? <div className="ms">{x.total} before penalties</div> : null}</td>
                  {x.scores.map((s, i) => <td key={i} className={`mono ${s.red ? 't-r' : ''}`} title={s.red ? 'The two models disagree by more than 1 mark' : s.adjusted ? 'Adjusted by you' : ''}>{s.score}{s.adjusted ? '*' : ''}</td>)}
                  <td className={`ms ${x.penaltyPct ? 't-r' : ''}`}>{x.similarityPct == null ? '…' : `${x.similarityPct}%`}{x.penaltyPct ? ` (−${x.penaltyPct}%)` : ''}</td>
                  <td><button className="abtn" onClick={() => setOpen(x.evaluationId)}>Why?</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <Evaluation id={open} onClose={() => setOpen(null)} onChanged={reload} />}
      {rule && <Rule g={rule} onClose={() => setRule(null)} onDone={(re) => { setRule(null); toast(re ? 'Upheld. The clarification is added and the project is being evaluated again.' : 'Answered. The student was emailed.'); reload(); }} />}
      {node}
    </main>
  );
}

function Evaluation({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const { data: d, setData } = useApi<Detail>(`/v1/evaluations/${id}`);
  const [edit, setEdit] = useState<Detail['scores'][number] | null>(null);
  return (
    <Drawer title={d ? d.name : 'Evaluation'} sub={d ? `${d.final} final · receipt ${d.receipt} · source of truth v${d.truthVersion}` : undefined} onClose={onClose}>
      {!d ? <Loading /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} data-testid="evaluation">
          {d.summary && <p style={{ margin: 0 }}>{d.summary}</p>}
          {(d.late || d.penaltyPct) ? <p className="ms" style={{ margin: 0 }}>{d.total} before penalties{d.late ? ` · ${d.late.days} day late (−${d.late.pct}%)` : ''}{d.penaltyPct ? ` · copying ${d.similarityPct}% (−${d.penaltyPct}%)` : ''}</p> : null}
          <section><h3 style={{ marginTop: 0 }}>Who did what</h3>
            {d.contributions.map((c, i) => <div key={i} className="lrow" style={{ padding: '4px 0' }}><span style={{ flex: 1 }}>{c.name}<div className="ms">{c.parts.length ? `Claims: ${c.parts.join(', ')}` : 'No parts claimed'}</div></span><span className="ms">{c.commits == null ? 'No repo' : `${c.commits} commit${c.commits === 1 ? '' : 's'}`}</span></div>)}
          </section>
          {d.scores.map((s) => (
            <section key={s.id} className="card" data-testid="score">
              <div className="ch"><b>{s.name}</b><span className="mono"><b>{s.adjusted ?? s.score}</b> / {s.max}</span></div>
              <p style={{ margin: '6px 0' }}>{s.reasoning}</p>
              {s.evidence.map((e, i) => <div key={i} className="ms">“{e.quote}” — {e.source}</div>)}
              {!s.evidence.length && <div className="ms t-r">No quote from the project supports this mark.</div>}
              <div className="ms" style={{ marginTop: 6 }}>Model A {s.scoreA} · Model B {s.scoreB}{s.red ? ' · they disagree by more than 1 mark' : ''}</div>
              {s.adjusted != null && <div className="ms">You changed this from {s.score}: {s.adjustReason}</div>}
              <details className="ms" style={{ marginTop: 6 }}><summary>Your standard for this criterion</summary>{Object.entries(s.standard).filter(([, v]) => v).map(([k, v]) => <div key={k}><b>{k}:</b> {v}</div>)}</details>
              <button className="abtn" style={{ marginTop: 6 }} onClick={() => setEdit(s)}>Change mark</button>
            </section>
          ))}
          {d.similar.length > 0 && <section><h3>Matching text in other projects</h3>{d.similar.map((m, i) => <div key={i} style={{ marginBottom: 8 }}><b>{m.with}</b> · {m.pct}% matching{m.passages.slice(0, 2).map((x, j) => <div key={j} className="ms">“…{x}…”</div>)}</div>)}</section>}
          {d.grievances.length > 0 && <section><h3>Grievances</h3>{d.grievances.map((g) => <div key={g.id} className="ms" style={{ marginBottom: 6 }}><b>{g.who}</b> ({g.state}): “{g.text}”{g.ruling && <div>Ruling: {g.ruling}</div>}</div>)}</section>}
        </div>
      )}
      {edit && d && <Adjust s={edit} onClose={() => setEdit(null)} onSave={async (score, reason) => {
        try { setData(await api<Detail>(`/v1/evaluations/${id}/scores/${edit.id}`, json('POST', { score, reason }))); setEdit(null); toast('Mark changed'); onChanged(); } catch (e) { toast(errText(e)); }
      }} />}
    </Drawer>
  );
}

function Adjust({ s, onClose, onSave }: { s: Detail['scores'][number]; onClose: () => void; onSave: (score: number | null, reason: string) => void }) {
  const [score, setScore] = useState(String(s.adjusted ?? s.score));
  const [reason, setReason] = useState('');
  return (
    <Modal title={`Change the mark for “${s.name}”`} onClose={onClose}>
      <label className="lbl" htmlFor="adj-score">Mark (out of {s.max})</label>
      <input id="adj-score" className="in mono" type="number" step={0.5} min={0} max={s.max} value={score} onChange={(e) => setScore(e.target.value)} />
      <label className="lbl" htmlFor="adj-reason" style={{ marginTop: 10 }}>Why? (the student sees this)</label>
      <textarea id="adj-reason" className="in" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="acts" style={{ marginTop: 14 }}>{s.adjusted != null && <button className="btn" onClick={() => onSave(null, reason || 'Back to the AI mark')}>Use the AI mark</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={reason.trim().length < 5 || score === ''} onClick={() => onSave(Number(score), reason.trim())}>Save</button></div>
    </Modal>
  );
}

function Rule({ g, onClose, onDone }: { g: Gr; onClose: () => void; onDone: (reevaluated: boolean) => void }) {
  const toast = useToast();
  const [uphold, setUphold] = useState(true);
  const [ruling, setRuling] = useState('');
  const [clar, setClar] = useState('');
  async function send() {
    try { const r = await api<{ reevaluated: boolean }>(`/v1/grievances/${g.id}/rule`, json('POST', { uphold, ruling, clarification: uphold ? clar : undefined })); onDone(r.reevaluated); } catch (e) { toast(errText(e)); }
  }
  return (
    <Modal title="Decide this grievance" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}><b>{g.who}</b> on {g.criterion} ({g.project}): “{g.text}”</p>
      <div className="seg" role="radiogroup" aria-label="Decision">
        <button role="radio" aria-checked={uphold} className={uphold ? 'on' : ''} onClick={() => setUphold(true)}>Uphold</button>
        <button role="radio" aria-checked={!uphold} className={!uphold ? 'on' : ''} onClick={() => setUphold(false)}>Don’t uphold</button>
      </div>
      <label className="lbl" htmlFor="rl-ruling" style={{ marginTop: 10 }}>Your answer to the student</label>
      <textarea id="rl-ruling" className="in" rows={2} value={ruling} onChange={(e) => setRuling(e.target.value)} />
      {uphold && <>
        <label className="lbl" htmlFor="rl-clar" style={{ marginTop: 10 }}>Clarification for the AI</label>
        <textarea id="rl-clar" className="in" rows={2} placeholder="e.g. Citations listed in an appendix count as citing sources." value={clar} onChange={(e) => setClar(e.target.value)} />
        <p className="ms" style={{ margin: '4px 0 0' }}>Added to your source of truth. This project is evaluated again with it, and so is every project you re-evaluate later.</p>
      </>}
      <div className="acts" style={{ marginTop: 14 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={ruling.trim().length < 5 || (uphold && clar.trim().length < 5)} onClick={send}>Send decision</button></div>
    </Modal>
  );
}
