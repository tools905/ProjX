'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import type { VivaTurn } from '@projx/shared';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, errText, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';

interface Item { id: string; name: string; questions: { text: string }[]; transcript: VivaTurn[]; calibScore: number | null; ai: number | null; reasoning: string | null }
interface Data { items: Item[]; stats: { n: number; meanAbsDiff: number | null; within1Pct: number | null; bias: number | null; verdict: string } }

/** Faculty calibration (Phase 1): mark 3-5 vivas yourself, blind, then see how close the AI's marks are to yours. */
export default function CalibrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="faculty"><Calibration id={id} /></RoleGate>;
}

function Calibration({ id }: { id: string }) {
  const { data, error, loading, reload } = useApi<Data>(`/v1/assessments/${id}/vivas/calibration`);
  const [open, setOpen] = useState<string | null>(null);
  if (loading && !data) return <main className="wrap"><Loading /></main>;
  if (error || !data) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const st = data.stats;
  const todo = data.items.filter((i) => i.calibScore == null);
  return (
    <main className="wrap">
      <Link className="back" href={`/faculty/assessments/${id}/results`}>← Results</Link>
      <div className="head"><div><h1>Viva calibration</h1><p className="sub">Mark a few vivas yourself without seeing the AI’s mark. Then see how close the AI is to you.</p></div></div>
      <section className="card" data-testid="calib-stats">
        <div className="facts" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))' }}>
          <div><span>Vivas you marked</span><b>{st.n}</b></div>
          <div><span>Average difference</span><b>{st.meanAbsDiff != null ? `${st.meanAbsDiff} marks` : '–'}</b></div>
          <div><span>Within 1 mark of you</span><b>{st.within1Pct != null ? `${st.within1Pct}%` : '–'}</b></div>
          <div><span>The AI marks</span><b>{st.bias == null ? '–' : st.bias > 0.3 ? `${st.bias} higher` : st.bias < -0.3 ? `${-st.bias} lower` : 'about the same'}</b></div>
        </div>
        <p style={{ marginBottom: 0 }}><b>{st.verdict}</b></p>
      </section>
      {!data.items.length && <section className="card"><p className="ms" style={{ margin: 0 }}>No finished vivas yet. Come back once a few students have taken theirs.</p></section>}
      {data.items.length > 0 && <section className="card" style={{ padding: 0 }}>
        <div className="cardhead"><h2>Vivas</h2><span className="ms">{todo.length ? `${todo.length} not marked by you` : 'All marked'}</span></div>
        {data.items.map((i) => <Row key={i.id} i={i} assessmentId={id} open={open === i.id} toggle={() => setOpen(open === i.id ? null : i.id)} onSaved={reload} />)}
      </section>}
    </main>
  );
}

function Row({ i, assessmentId, open, toggle, onSaved }: { i: Item; assessmentId: string; open: boolean; toggle: () => void; onSaved: () => unknown }) {
  const [score, setScore] = useState('');
  const toast = useToast();
  return (
    <div className="lrow" style={{ flexDirection: 'column', alignItems: 'stretch', padding: '12px 16px', gap: 8 }} data-testid="calib-row">
      <div className="ch">
        <button className="abtn" onClick={toggle} aria-expanded={open}><b>{i.name}</b></button>
        <span className="mono">{i.calibScore != null ? <>You {i.calibScore} · AI {i.ai ?? '–'}</> : <span className="ms">Not marked yet</span>}</span>
      </div>
      {open && <>
        <div className="card" style={{ background: 'var(--s2)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {i.transcript.map((t, n) => <div key={n}><b>{t.role === 'ai' ? 'Examiner' : 'Student'}:</b> {t.text}</div>)}
        </div>
        {i.calibScore == null
          ? <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <label style={{ width: 140 }}><span className="lbl">Your mark (out of 10)</span><input className="in" type="number" min={0} max={10} step={0.5} value={score} onChange={(e) => setScore(e.target.value)} /></label>
              <button className="btn p" disabled={score === '' || Number(score) < 0 || Number(score) > 10} onClick={async () => {
                try { await api(`/v1/assessments/${assessmentId}/vivas/${i.id}/calibrate`, json('POST', { score: Number(score) })); toast('Saved. The AI’s mark is now shown.'); onSaved(); } catch (e) { toast(errText(e)); }
              }}>Save my mark</button>
            </div>
          : i.reasoning && <p className="ms" style={{ margin: 0 }}>AI’s reason: {i.reasoning}</p>}
      </>}
    </div>
  );
}
