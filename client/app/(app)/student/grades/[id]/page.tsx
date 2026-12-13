'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { RoleGate } from '@/components/role-gate';
import { Bar, ScoreRing, Swipe } from '@/components/swipe';
import { ErrorCard, Loading, Modal, errText, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { LINK_STATUS_LABEL, type IntegrityCheck, type LinkCheck, readable, OUTCOMES_ENABLED } from '@projx/shared';
import { IntegrityChecks } from '@/components/integrity-checks';

interface Score { id: string; name: string; max: number; score: number; reasoning: string; evidence: { quote: string; source: string; why?: string }[]; adjustReason: string | null;
  weightPct?: number | null; outcome?: { code: string; statement: string } | null }
interface Attain { cos: { code: string; statement: string; pct: number }[]; pos: { code: string; title: string; pct: number }[] }
interface G { id: string; scoreId: string | null; text: string; state: 'open' | 'upheld' | 'rejected'; ruling: string | null; mine: boolean }
interface R {
  id: string; title: string; published: boolean; course?: string; pending?: { startsAt: string | null } | null;
  result?: null | { updating: boolean; final?: number; total?: number; max?: number; latePenaltyPct?: number; penaltyPct?: number; summary?: string | null; scores?: Score[]; attainment?: Attain | null; linkChecks?: LinkCheck[];
    viva?: null | { status: string | null; score: number | null; weightPct: number; reasoning: string | null; evidence: { quote: string; question: string }[]; projectPct: number | null; overallPct: number | null } | null; integrity?: IntegrityCheck[];
    /** Team split: faculty moved this member's project mark up or down, with a reason. */
    member?: { delta: number; reason: string; projectPct: number | null } | null };
  grievances?: G[];
}

/** A published result: the mark for each criterion, why, and the evidence. Grievances are raised per criterion. */
export default function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="student"><Result id={id} /></RoleGate>;
}

function Result({ id }: { id: string }) {
  const toast = useToast();
  const { data: r, error, loading, reload, setData } = useApi<R>(`/v1/student/grades/${id}`);
  const [ask, setAsk] = useState<Score | null>(null);
  if (loading && !r) return <main className="wrap"><Loading /></main>;
  if (error || !r) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const res = r.result;
  const open = (sid: string) => r.grievances?.find((g) => g.scoreId === sid && g.state === 'open');
  return (
    <main className="wrap">
      <Link className="back" href="/student/grades">← Grades</Link>
      <div className="head"><div><h1>{r.title}</h1>{r.course && <p className="sub">{r.course}</p>}</div></div>
      {!r.published && <div className="card" data-testid="not-published"><b>Being reviewed</b><p className="sub">Your faculty haven’t published results yet. You’ll get an email when they do.</p></div>}
      {r.published && !res && r.pending && <div className="card" data-testid="pending"><b>Waiting for AI evaluation</b><p className="sub">{r.pending.startsAt
        ? `Your submission is in. AI evaluation starts at the deadline, ${new Date(r.pending.startsAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}. Your faculty then review it, and your result appears here.`
        : 'Your submission is in. It is being evaluated or waiting for your faculty to review it. Your result appears here once they publish it.'}</p></div>}
      {r.published && !res && !r.pending && <div className="card"><b>No result</b><p className="sub">You didn’t submit anything for this project.</p></div>}
      {res?.updating && <div className="card"><b>Being updated</b><p className="sub">Your project is being evaluated again after a grievance ruling. Check back in a few minutes.</p></div>}
      {res && !res.updating && (
        <>
          <section className="card phero rise" data-testid="result" style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
            <ScoreRing value={res.final!} max={res.max!} testId="final" />
            <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="eye">Your result</span>
              {res.summary && <p style={{ margin: 0 }}>{readable(res.summary)}</p>}
              {(res.latePenaltyPct || res.penaltyPct) ? <p className="ms" style={{ margin: 0 }}>{res.total} before {[res.latePenaltyPct ? `${res.latePenaltyPct}% late penalty` : '', res.penaltyPct ? `a ${res.penaltyPct}% copying penalty (much of your text matches another project; ask your faculty if this is wrong)` : ''].filter(Boolean).join(' and ')}.</p> : null}
              <span className="ms">Swipe through each criterion below to see why.</span>
            </div>
          </section>
          {res.member && <section className="card rise" data-testid="member-split"><b>Your share of the team mark: {res.member.delta > 0 ? '+' : ''}{res.member.delta} points{res.member.projectPct != null ? ` (project ${res.member.projectPct}%)` : ''}</b><p className="sub" style={{ margin: '6px 0 0' }}>{res.member.reason}</p></section>}
          {res.integrity && <section className="card rise" data-testid="integrity-result">
            <h2 style={{ marginTop: 0 }}>Plagiarism and copying checks</h2>
            <IntegrityChecks checks={res.integrity} />
            <p className="ms" style={{ marginBottom: 0 }}>These checks don’t change your mark on their own; your faculty look at anything marked “Check”.{res.penaltyPct ? ` A ${res.penaltyPct}% copying penalty was applied.` : ''}</p>
          </section>}
          {res.viva && <section className="card rise" data-testid="viva-result">
            <h2 style={{ marginTop: 0 }}>AI viva and overall mark</h2>
            <div className="facts" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
              <div><span>Project</span><b>{res.viva.projectPct != null ? `${res.viva.projectPct}%` : '–'}</b></div>
              <div><span>Viva ({res.viva.weightPct}% of your mark)</span><b>{res.viva.score != null ? `${res.viva.score} / 10` : res.viva.status === 'missed' ? 'Missed' : 'Not marked yet'}</b></div>
              <div><span>Overall</span><b>{res.viva.overallPct != null && res.viva.score != null ? `${res.viva.overallPct}%` : '–'}</b></div>
            </div>
            {res.viva.reasoning && <p style={{ marginBottom: 0 }}>{res.viva.reasoning}</p>}
            {res.viva.evidence.map((e, i) => <blockquote key={i} className="quote" style={{ margin: '8px 0 0' }}>“{e.quote}”{e.question && <div className="ms">{e.question}</div>}</blockquote>)}
          </section>}
          <section className="card rise" data-testid="breakdown" style={{ animationDelay: '60ms' }}>
            <h2 style={{ marginTop: 0 }}>How your mark adds up</h2>
            <table className="tbl"><thead><tr><th>Criterion</th><th>Weightage</th>{OUTCOMES_ENABLED && <th>Course outcome</th>}<th style={{ textAlign: 'right' }}>Mark</th></tr></thead>
              <tbody>{res.scores!.map((s) => <tr key={s.id}><td>{s.name}</td><td className="mono">{s.weightPct != null ? `${s.weightPct}%` : '–'}</td>{OUTCOMES_ENABLED && <td title={s.outcome?.statement}>{s.outcome?.code ?? '–'}</td>}<td className="mono" style={{ textAlign: 'right' }}>{s.score} / {s.max}</td></tr>)}
                <tr><td colSpan={OUTCOMES_ENABLED ? 3 : 2}><b>Total</b>{(res.latePenaltyPct || res.penaltyPct) ? <span className="ms"> (before penalties {res.total})</span> : null}</td><td className="mono" style={{ textAlign: 'right' }}><b>{res.final} / {res.max}</b></td></tr></tbody></table>
            {OUTCOMES_ENABLED && res.attainment && (res.attainment.cos.length > 0) && <div className="grid g2" style={{ marginTop: 14 }} data-testid="attainment">
              <div><span className="lbl">Course outcomes</span>{res.attainment.cos.map((c) => <div key={c.code} style={{ marginBottom: 8 }}><div className="ch"><span title={c.statement}><b>{c.code}</b> <span className="ms">{c.statement}</span></span><b className="mono">{c.pct}%</b></div><Bar value={c.pct} max={100} /></div>)}</div>
              <div><span className="lbl">Programme outcomes</span>{res.attainment.pos.map((p) => <div key={p.code} style={{ marginBottom: 8 }}><div className="ch"><span title={p.title}><b>{p.code}</b> <span className="ms">{p.title}</span></span><b className="mono">{p.pct}%</b></div><Bar value={p.pct} max={100} /></div>)}</div>
            </div>}
          </section>
          {(res.linkChecks?.length ?? 0) > 0 && (
            <section className="card" data-testid="link-checks">
              <h2 style={{ marginTop: 0 }}>Links we tested</h2>
              {res.linkChecks!.map((l, i) => <div key={i} className="lrow" style={{ padding: '6px 0' }}><span className={`pill ${l.status === 'passed' ? 'g' : l.status === 'failed' ? 'r' : 'n'}`}>{LINK_STATUS_LABEL[l.status]}</span>
                <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-all' }}>{l.url}<div className="ms">{l.detail}</div></span></div>)}
            </section>
          )}
          <section className="rise" style={{ animationDelay: '120ms' }}>
            <Swipe label="Marks by criterion" tabs={res.scores!.map((s) => s.name)} full>
              {res.scores!.map((s) => <Criterion key={s.id} s={s} open={open(s.id)} done={r.grievances?.filter((x) => x.scoreId === s.id && x.state !== 'open') ?? []} onAsk={() => setAsk(s)} />)}
            </Swipe>
          </section>
        </>
      )}
      {ask && <Grievance score={ask} onClose={() => setAsk(null)} onSend={async (text) => {
        try { setData(await api<R>(`/v1/student/grades/${id}/grievances`, json('POST', { scoreId: ask.id, text }))); setAsk(null); toast('Grievance sent to your faculty'); } catch (e) { toast(errText(e)); }
      }} />}
    </main>
  );
}

/** One criterion: mark with an animated bar, the reason, evidence on tap, and the grievance button. */
function Criterion({ s, open, done, onAsk }: { s: Score; open?: G; done: G[]; onAsk: () => void }) {
  const [show, setShow] = useState(false);
  return (
    <div className="card hcard" data-testid="criterion" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="ch"><h2>{s.name}</h2><b className="mono" style={{ fontSize: 22 }}>{s.score}<span className="ms"> / {s.max}</span></b></div>
      {(s.weightPct != null || (OUTCOMES_ENABLED && s.outcome)) && <p className="ms" style={{ margin: 0 }}>{s.weightPct != null ? `${s.weightPct}% of the total` : ''}{OUTCOMES_ENABLED && s.weightPct != null && s.outcome ? ' · ' : ''}{OUTCOMES_ENABLED && s.outcome ? `${s.outcome.code}: ${s.outcome.statement}` : ''}</p>}
      <Bar value={s.score} max={s.max} />
      <p style={{ margin: 0 }}>{readable(s.reasoning)}</p>
      {s.evidence.length > 0 && <>
        <button className="abtn" style={{ alignSelf: 'flex-start' }} aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'} evidence from your work ({s.evidence.length})</button>
        <div className={`reveal ${show ? 'open' : ''}`}><div>{s.evidence.map((e, i) => <div key={i} className="quote">“{readable(e.quote)}” <span className="ms">— {e.source}</span>{e.why && <div className="ms" style={{ marginTop: 4 }}>{e.why}</div>}</div>)}</div></div>
      </>}
      {s.adjustReason && <p className="ms" style={{ margin: 0 }}>Adjusted by your faculty: {s.adjustReason}</p>}
      {done.map((x, i) => <p key={i} className="ms" style={{ margin: 0 }}>Grievance {x.state}: {x.ruling}</p>)}
      <div>{open ? <span className="pill a">Grievance sent · waiting for faculty</span> : <button className="abtn" onClick={onAsk}>This reason looks wrong</button>}</div>
    </div>
  );
}

function Grievance({ score, onClose, onSend }: { score: Score; onClose: () => void; onSend: (t: string) => void }) {
  const [t, setT] = useState('');
  return (
    <Modal title="Raise a grievance" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}>About “{score.name}” ({score.score} / {score.max}). Say what the reason missed or got wrong. Your faculty decide, and a fair point improves how every project is marked.</p>
      <textarea className="in" rows={4} aria-label="What looks wrong?" placeholder="e.g. Our citations are in the appendix on page 12." value={t} onChange={(e) => setT(e.target.value)} />
      <div className="acts" style={{ marginTop: 14 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={t.trim().length < 10} onClick={() => onSend(t.trim())}>Send</button></div>
    </Modal>
  );
}
