'use client';
import { useEffect, useRef, useState } from 'react';
import { readable, type VivaTurn } from '@projx/shared';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { errText, useToast } from '@/components/ui';

/**
 * F-EVAL-13 · Faculty review deck in the project slider: why the AI gave each mark, one criterion card at a time.
 * Swipe (or press) right to confirm, left to flag for a check; change the mark on the card first if needed.
 * The viva replay and the transcript sit above it; the transcript is off until faculty turn it on.
 * Every decision and change is audited on the server and listed in the change log.
 */
export type DeckScore = { id: string; name: string; max: number; score: number; scoreA: number; scoreB: number; red: boolean; reasoning: string; evidence: { quote: string; source: string; why?: string }[]; adjusted: number | null };
type LogItem = { id: string; at: string; scoreId: string; decision: 'confirmed' | 'flagged'; by: string; criterion: string; mark: number; max: number; ai: number; changed: boolean };
interface VivaRow { id: string; submissionId: string; name: string; status: string; transcript: VivaTurn[]; snapshots: (string | null)[]; startedAt: string | null }

const SWIPE = 110; // px of drag that counts as a swipe
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function ReviewDeck({ evalId, assessmentId, submissionId, scores, onChanged }: { evalId: string; assessmentId: string; submissionId: string | null; scores: DeckScore[]; onChanged: (d: unknown) => void }) {
  const toast = useToast();
  const { data: log, setData: setLog } = useApi<{ items: LogItem[] }>(`/v1/evaluations/${evalId}/review-log`);
  const decided = new Set((log?.items ?? []).map((l) => l.scoreId));
  const firstOpen = scores.findIndex((s) => !decided.has(s.id));
  const [idx, setIdx] = useState<number | null>(null);
  const i = idx ?? (log ? (firstOpen < 0 ? scores.length : firstOpen) : 0);
  const s = scores[i];
  const current = s ? (s.adjusted ?? s.score) : 0;
  const [mark, setMark] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [fly, setFly] = useState<'' | 'confirmed' | 'flagged'>('');
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  useEffect(() => { setMark(null); setReason(''); setDx(0); }, [i]);
  const value = mark ?? current;
  const changed = s != null && value !== current;
  const step = (d: number) => s && setMark(Math.max(0, Math.min(s.max, Math.round((value + d) * 2) / 2)));

  async function decide(decision: 'confirmed' | 'flagged') {
    if (!s || busy) return;
    if (decision === 'confirmed' && changed && reason.trim().length < 5) { toast('Say why you changed the mark (the student sees this).'); setDx(0); return; }
    setBusy(true); setFly(decision);
    try {
      if (decision === 'confirmed' && changed) onChanged(await api<unknown>(`/v1/evaluations/${evalId}/scores/${s.id}`, json('POST', { score: value, reason: reason.trim() })));
      setLog(await api<{ items: LogItem[] }>(`/v1/evaluations/${evalId}/scores/${s.id}/review`, json('POST', { decision })));
      await new Promise((r) => setTimeout(r, 260));
      setIdx(i + 1);
    } catch (e) { toast(errText(e)); } finally { setBusy(false); setFly(''); setDx(0); }
  }

  const offset = fly === 'confirmed' ? 600 : fly === 'flagged' ? -600 : dx;
  const edge = offset > SWIPE / 2 ? 'var(--g)' : offset < -SWIPE / 2 ? 'var(--a)' : s?.red ? 'var(--r)' : 'var(--line)';
  return (
    <section className="dcol" style={{ gap: 12 }} data-testid="review-deck">
      <VivaReplay assessmentId={assessmentId} submissionId={submissionId} />
      <div className="ch"><h3 style={{ margin: 0 }}>Review AI marks</h3>
        <span className="ms mono">{Math.min(i + 1, scores.length)} of {scores.length} · {decided.size} reviewed</span></div>
      {s ? (
        <>
          <div data-testid="review-card" aria-roledescription="review card"
            onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button,input,textarea,a')) return; start.current = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { if (start.current != null) setDx(e.clientX - start.current); }}
            onPointerUp={() => { if (start.current == null) return; start.current = null; if (dx > SWIPE) decide('confirmed'); else if (dx < -SWIPE) decide('flagged'); else setDx(0); }}
            style={{ border: `1px solid ${edge}`, borderRadius: 12, padding: 18, background: 'var(--s2)', touchAction: 'pan-y', userSelect: 'none', cursor: 'grab',
              transform: `translateX(${offset}px) rotate(${offset / 40}deg)`, opacity: fly ? 0 : 1, transition: start.current != null ? 'none' : 'transform .32s cubic-bezier(.2,.8,.2,1), opacity .32s' }}>
            <div className="ch" style={{ alignItems: 'flex-start' }}>
              <b style={{ fontSize: 16 }}>{s.name}</b>
              {s.red ? <span className="pill r">Check · A {s.scoreA} vs B {s.scoreB}</span> : <span className="pill g">Models agree</span>}
            </div>
            <div style={{ display: 'flex', gap: 18, alignItems: 'flex-end', flexWrap: 'wrap', margin: '14px 0' }}>
              <div><div className="lbl">Mark</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button className="abtn" aria-label="Lower mark" disabled={busy || value <= 0} onClick={() => step(-0.5)}>−</button>
                  <b className="mono" style={{ fontSize: 26, minWidth: 56, textAlign: 'center' }} data-testid="review-mark">{value}</b>
                  <button className="abtn" aria-label="Raise mark" disabled={busy || value >= s.max} onClick={() => step(0.5)}>+</button>
                  <span className="ms mono">/ {s.max}</span>
                </div></div>
              <div className="ms mono">Model A {s.scoreA} · Model B {s.scoreB}<br />{changed ? `You are changing it from ${current}` : s.adjusted != null ? `Changed earlier from AI ${s.score}` : s.red ? 'Gap over 1 mark: needs your eye' : 'Average of both models'}</div>
            </div>
            <div className="lbl">Why</div>
            <p style={{ margin: '2px 0 10px' }}>{readable(s.reasoning) || 'No reason given.'}</p>
            {s.evidence.length ? s.evidence.slice(0, 2).map((e, k) => <blockquote key={k} className="quote" style={{ margin: '0 0 6px' }}>“{readable(e.quote)}”<cite>{e.source}</cite></blockquote>)
              : <div className="ms t-r">No quote from the project supports this mark.</div>}
            {changed && <div style={{ marginTop: 10 }}><label className="lbl" htmlFor={`rv-${s.id}`}>Why are you changing it? (the student sees this)</label>
              <input id={`rv-${s.id}`} className="in" value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn" style={{ flex: 1, color: 'var(--a)' }} disabled={busy} onClick={() => decide('flagged')} data-testid="review-flag">← Flag for check</button>
            <button className="btn p" style={{ flex: 1 }} disabled={busy} onClick={() => decide('confirmed')} data-testid="review-confirm">{changed ? 'Save and confirm →' : 'Confirm →'}</button>
          </div>
          <span className="ms">Drag the card right to confirm or left to flag. Flagging marks the project “Check”.</span>
        </>
      ) : (
        <div className="banner" data-testid="review-done"><span><b>All {scores.length} criteria reviewed.</b> <button className="lnk" onClick={() => setIdx(0)}>Go through them again</button></span></div>
      )}
      <div className="dcol" style={{ gap: 4 }} data-testid="review-log">
        <span className="lbl">Change log · audited</span>
        {!log?.items.length && <span className="ms">Nothing yet. Each confirm, flag and mark change is logged here with your name and time.</span>}
        {log?.items.slice(0, 12).map((l) => (
          <div key={l.id} className="lrow" style={{ padding: '4px 0', gap: 8 }}>
            <span className={`pill ${l.decision === 'confirmed' ? 'g' : 'a'}`}>{l.decision === 'confirmed' ? 'Confirmed' : 'Flagged'}</span>
            <span style={{ flex: 1 }}>{l.criterion} at <span className="mono">{l.mark}/{l.max}</span>{l.changed ? <span className="ms"> (AI {l.ai})</span> : null}</span>
            <span className="ms">{l.by} · {time(l.at)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The viva as faculty can replay it today: camera photos stepped in time with the transcript. No video is recorded yet. */
function VivaReplay({ assessmentId, submissionId }: { assessmentId: string; submissionId: string | null }) {
  const { data } = useApi<{ enabled: boolean; items: VivaRow[] }>(`/v1/assessments/${assessmentId}/vivas`);
  const rows = (data?.items ?? []).filter((r) => r.submissionId === submissionId && r.transcript.length > 0);
  const [who, setWho] = useState(0);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showTx, setShowTx] = useState(false);
  const r = rows[Math.min(who, Math.max(0, rows.length - 1))];
  const turns = r?.transcript ?? [];
  useEffect(() => { if (!playing) return; const t = setInterval(() => setAt((n) => { if (n >= turns.length - 1) { setPlaying(false); return n; } return n + 1; }), 2500); return () => clearInterval(t); }, [playing, turns.length]);
  if (!data?.enabled || !r) return null;
  const pics = r.snapshots.filter((x): x is string => !!x);
  const pic = pics.length ? pics[Math.min(pics.length - 1, Math.floor((at / Math.max(1, turns.length)) * pics.length))] : null;
  const t = turns[at];
  return (
    <div className="dcol" style={{ gap: 8 }} data-testid="viva-replay">
      <div className="ch"><h3 style={{ margin: 0 }}>AI viva replay</h3>
        {rows.length > 1 && <select className="in" style={{ width: 'auto' }} aria-label="Team member" value={who} onChange={(e) => { setWho(Number(e.target.value)); setAt(0); setPlaying(false); }}>{rows.map((x, k) => <option key={x.id} value={k}>{x.name}</option>)}</select>}</div>
      <div style={{ position: 'relative', aspectRatio: '16 / 9', background: 'var(--s2)', border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
        {pic ? <img src={pic} alt={`${r.name} during the viva`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="ms">No camera photos for this viva</span>}
        <button className="btn" aria-label={playing ? 'Pause replay' : 'Play replay'} onClick={() => { if (at >= turns.length - 1) setAt(0); setPlaying(!playing); }} style={{ position: 'relative', borderRadius: 99, width: 52, height: 52 }} data-testid="viva-play">{playing ? '❚❚' : '▶'}</button>
        {t && <div style={{ position: 'absolute', left: 10, right: 10, bottom: 10, background: 'rgba(10,10,10,.8)', color: '#fff', borderRadius: 6, padding: '6px 10px', fontSize: 13 }}><b>{t.role === 'ai' ? 'Examiner' : r.name.split(' ')[0]}:</b> {t.text}</div>}
      </div>
      <input type="range" min={0} max={Math.max(0, turns.length - 1)} value={at} onChange={(e) => { setAt(Number(e.target.value)); setPlaying(false); }} aria-label="Viva position" />
      <div className="ch"><span className="ms mono">Turn {at + 1} of {turns.length}{t?.at ? ` · ${time(t.at)}` : ''}</span><span className="ms">Photos and words from the viva. Video is not recorded yet.</span></div>
      <label className="lrow" style={{ gap: 8, cursor: 'pointer' }}>
        <input type="checkbox" role="switch" checked={showTx} onChange={(e) => setShowTx(e.target.checked)} data-testid="transcript-toggle" />
        <span><b>Show transcript</b> <span className="ms">Off by default</span></span>
      </label>
      {showTx && <div data-testid="transcript" style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {turns.map((x, k) => <button key={k} className="lnk" onClick={() => { setAt(k); setPlaying(false); }} style={{ textAlign: 'left', fontWeight: k === at ? 600 : 400, color: 'inherit' }}><b>{x.role === 'ai' ? 'Examiner' : r.name.split(' ')[0]}:</b> {x.text}</button>)}
      </div>}
    </div>
  );
}
