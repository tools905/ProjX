'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, Modal, errText, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';

interface Score { id: string; name: string; max: number; score: number; reasoning: string; evidence: { quote: string; source: string }[]; adjustReason: string | null }
interface G { id: string; scoreId: string | null; text: string; state: 'open' | 'upheld' | 'rejected'; ruling: string | null; mine: boolean }
interface R {
  id: string; title: string; published: boolean; course?: string; pending?: { startsAt: string | null } | null;
  result?: null | { updating: boolean; final?: number; total?: number; max?: number; latePenaltyPct?: number; penaltyPct?: number; summary?: string | null; scores?: Score[] };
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
          <section className="card phero" data-testid="result">
            <span className="eye">Your result</span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><b className="mono" style={{ fontSize: 44 }} data-testid="final">{res.final}</b><span className="sub">out of {res.max}</span></div>
            {(res.latePenaltyPct || res.penaltyPct) ? <p className="ms" style={{ margin: 0 }}>{res.total} before {[res.latePenaltyPct ? `${res.latePenaltyPct}% late penalty` : '', res.penaltyPct ? `${res.penaltyPct}% similarity penalty` : ''].filter(Boolean).join(' and ')}.</p> : null}
            {res.summary && <p style={{ marginBottom: 0 }}>{res.summary}</p>}
          </section>
          {res.scores!.map((s) => {
            const g = open(s.id);
            const done = r.grievances?.filter((x) => x.scoreId === s.id && x.state !== 'open') ?? [];
            return (
              <section key={s.id} className="card hcard" data-testid="criterion">
                <div className="ch"><h2>{s.name}</h2><b className="mono">{s.score} / {s.max}</b></div>
                <p style={{ margin: 0 }}>{s.reasoning}</p>
                {s.evidence.length > 0 && <div className="ms">{s.evidence.map((e, i) => <div key={i}>“{e.quote}” <span className="ms">— {e.source}</span></div>)}</div>}
                {s.adjustReason && <p className="ms" style={{ margin: 0 }}>Adjusted by your faculty: {s.adjustReason}</p>}
                {done.map((x, i) => <p key={i} className="ms" style={{ margin: 0 }}>Grievance {x.state}: {x.ruling}</p>)}
                <div>{g ? <span className="pill a">Grievance sent · waiting for faculty</span> : <button className="abtn" onClick={() => setAsk(s)}>This reason looks wrong</button>}</div>
              </section>
            );
          })}
        </>
      )}
      {ask && <Grievance score={ask} onClose={() => setAsk(null)} onSend={async (text) => {
        try { setData(await api<R>(`/v1/student/grades/${id}/grievances`, json('POST', { scoreId: ask.id, text }))); setAsk(null); toast('Grievance sent to your faculty'); } catch (e) { toast(errText(e)); }
      }} />}
    </main>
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
