'use client';
import { useState } from 'react';
import { authorshipLight, type VivaTurn } from '@projx/shared';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { errText, useToast } from '@/components/ui';

interface VivaRow {
  id: string; submissionId: string; userId: string; name: string; rollNo: string | null; status: string; opensAt: string; closesAt: string;
  startedAt: string | null; endedAt: string | null; scoring: string | null; scoreA: number | null; scoreB: number | null; score: number | null;
  adjusted: number | null; adjustReason: string | null; final: number | null; red: boolean; reasoning: string | null; authorship: number | null;
  evidence: { quote: string; question: string }[]; questions: { text: string; about?: string }[]; transcript: VivaTurn[]; snapshots: (string | null)[]; editedAt?: string | null; originalTranscript?: VivaTurn[] | null;
}
const STATUS: Record<string, string> = { scheduled: 'Opens later', open: 'Open, not taken yet', in_progress: 'In progress', done: 'Taken', missed: 'Missed' };
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Each team member's AI viva in the project drawer: status, the two models' marks, the reason, the transcript and photos. */
export function VivaPanel({ assessmentId, submissionId }: { assessmentId: string; submissionId: string }) {
  const { data, reload } = useApi<{ enabled: boolean; weightPct?: number; items: VivaRow[] }>(`/v1/assessments/${assessmentId}/vivas`);
  // Show where the viva will be while it loads (it can take a few seconds), rather than nothing.
  if (!data) return <section className="dcol" style={{ gap: 8 }} data-testid="viva-panel-loading"><h3 style={{ margin: 0 }}>AI viva</h3><p className="ms" style={{ margin: 0 }}>Loading the AI viva…</p></section>;
  if (!data.enabled) return null;
  const rows = data.items.filter((r) => r.submissionId === submissionId);
  return (
    <section className="dcol" style={{ gap: 8 }} data-testid="viva-panel">
      <div className="ch"><h3 style={{ margin: 0 }}>AI viva</h3><span className="ms">{data.weightPct}% of each student’s mark</span></div>
      {!rows.length && <p className="ms" style={{ margin: 0 }}>No viva yet. It opens as soon as this team submits.</p>}
      {rows.map((r) => <VivaItem key={r.id} r={r} assessmentId={assessmentId} onChanged={reload} />)}
    </section>
  );
}

function VivaItem({ r, assessmentId, onChanged }: { r: VivaRow; assessmentId: string; onChanged: () => unknown }) {
  const [edit, setEdit] = useState(false);
  const [score, setScore] = useState(String(r.final ?? ''));
  const [reason, setReason] = useState('');
  const toast = useToast();
  const shown = r.final;
  return (
    <div className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="ch">
        <span><b>{r.name}</b> {r.rollNo && <span className="ms mono">{r.rollNo}</span>}<div className="ms">{STATUS[r.status] ?? r.status}{r.status === 'scheduled' ? ` · ${when(r.opensAt)}` : r.status === 'open' ? ` · closes ${when(r.closesAt)}` : r.endedAt ? ` · ${when(r.endedAt)}` : ''}</div></span>
        <span style={{ textAlign: 'right' }}>
          {shown != null ? <b className="mono" style={{ fontSize: 20 }}>{shown}<span className="ms"> / 10{r.adjusted != null ? '*' : ''}</span></b> : r.scoring === 'queued' ? <span className="ms">Marking…</span> : r.scoring === 'failed' ? <span className="pill r">Needs your mark</span> : null}
          {r.scoreA != null && r.scoreB != null && <div className={`ms ${r.red ? 't-r' : ''}`}>A {r.scoreA} · B {r.scoreB}{r.red ? ' · models disagree' : ''}</div>}
          {authorshipLight(r.authorship) && <div data-testid="authorship-light"><span className={`pill ${({ green: 'g', amber: 'a', red: 'r' } as const)[authorshipLight(r.authorship)!]}`} title="How sure the AI is that this student did and understands the work (green ≥ 80, amber 65-79, red below 65)">Authorship {r.authorship}%</span></div>}
        </span>
      </div>
      {r.reasoning && <p style={{ margin: 0 }}>{r.reasoning}</p>}
      {r.adjustReason && <p className="ms" style={{ margin: 0 }}>Your change: {r.adjustReason}</p>}
      {r.evidence.map((e, i) => <blockquote key={i} className="quote" style={{ margin: 0 }}>“{e.quote}”{e.question && <div className="ms">{e.question}</div>}</blockquote>)}
      {r.editedAt && <details data-testid="viva-edited"><summary className="ms"><span className="pill b">Student fixed the transcript</span> {new Date(r.editedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · see what was first heard</summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>{(r.originalTranscript ?? []).filter((t) => t.role === 'student').map((t, i) => <div key={i} className="ms">{i + 1}. {t.text}</div>)}</div></details>}
      {r.transcript.length > 0 && <details><summary className="ms">Transcript ({r.transcript.filter((t) => t.role === 'student').length} answers)</summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>{r.transcript.map((t, i) => <div key={i}><b>{t.role === 'ai' ? 'Examiner' : r.name.split(' ')[0]}:</b> {t.text}</div>)}</div></details>}
      {r.questions.length > 0 && <details><summary className="ms">Questions ({r.questions.length})</summary><ol style={{ margin: '6px 0 0' }}>{r.questions.map((q, i) => <li key={i}>{q.text}{q.about === 'clarify' && <span className="pill n" style={{ marginLeft: 6 }} title="Follows up something the AI evaluation found unclear">from the evaluation</span>}{q.about === 'faculty' && <span className="ms"> (yours)</span>}</li>)}</ol></details>}
      {r.snapshots.some(Boolean) && <div style={{ display: 'flex', gap: 6 }}>{r.snapshots.filter(Boolean).map((u, i) => <img key={i} src={u!} alt={`Camera photo ${i + 1} of ${r.name}`} style={{ width: 96, height: 72, objectFit: 'cover', borderRadius: 6 }} />)}</div>}
      {['done', 'missed'].includes(r.status) && (edit
        ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ width: 110 }}><span className="lbl">Mark (out of 10)</span><input className="in" type="number" min={0} max={10} step={0.5} value={score} onChange={(e) => setScore(e.target.value)} /></label>
            <label style={{ flex: 1, minWidth: 200 }}><span className="lbl">Why? (the student sees this)</span><input className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
            <button className="btn" onClick={() => setEdit(false)}>Cancel</button>
            <button className="btn p" disabled={reason.trim().length < 5 || score === '' || Number(score) < 0 || Number(score) > 10} onClick={async () => {
              try { await api(`/v1/assessments/${assessmentId}/vivas/${r.id}/adjust`, json('POST', { score: Number(score), reason: reason.trim() })); toast('Viva mark changed'); setEdit(false); onChanged(); } catch (e) { toast(errText(e)); }
            }}>Save</button>
          </div>
        : <div><button className="abtn" onClick={() => setEdit(true)}>Change viva mark</button></div>)}
    </div>
  );
}
