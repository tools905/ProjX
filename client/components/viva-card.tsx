'use client';
import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { countdown } from '@/lib/format';

export interface VivaInfo {
  enabled: boolean; title?: string; waiting?: 'evaluation' | null; windowHours?: number; practice?: boolean; practiceStatus?: string | null; lengthMin?: number; questions?: number; requireCamera?: boolean; weightPct?: number; mode?: 'live' | 'browser';
  session?: { status: 'scheduled' | 'open' | 'in_progress' | 'done' | 'missed' | 'superseded'; opensAt: string; closesAt: string; consented: boolean; startedAt: string | null; endedAt: string | null; answered: number; score: number | null; editUntil?: string | null; edited?: boolean; transcript?: { role: 'ai' | 'student'; text: string }[] } | null;
}
export const vivaWhen = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The AI viva on the assessment page: when it opens, the button to take it, or that it is done. */
export function VivaCard({ assessmentId }: { assessmentId: string }) {
  const { data: v } = useApi<VivaInfo>(`/v1/student/assessments/${assessmentId}/viva`);
  if (!v?.enabled) return null;
  const s = v.session;
  const href = `/student/assessments/${assessmentId}/viva`;
  return (
    <section className="card hcard" data-testid="viva-card"><h2>AI viva</h2>
      {!s && <p className="ms" style={{ margin: 0 }}>As soon as your work is submitted and the AI has read it, a short spoken viva opens and stays open for a limited time. About {v.lengthMin} minutes, camera on, one attempt. It is {v.weightPct}% of your mark.</p>}
      {s?.status === 'scheduled' && v.waiting === 'evaluation' && <><p style={{ margin: 0 }}><b>Getting ready</b> <span className="ms">The AI is reading your submission; your viva opens in a minute or two.</span></p>
        <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}><Link className="btn" href={href} data-testid="viva-wait">Wait on the viva page</Link></div></>}
      {s?.status === 'scheduled' && v.waiting !== 'evaluation' && <><p style={{ margin: 0 }}><b>Opens {vivaWhen(s.opensAt)}</b> <span className="ms">({countdown(s.opensAt)})</span></p>
        <p className="ms" style={{ margin: 0 }}>You get an email when it opens.</p></>}
      {(s?.status === 'open' || s?.status === 'in_progress') && <><p style={{ margin: 0 }}><b>Open now</b> <span className="ms">until {vivaWhen(s.closesAt)} ({countdown(s.closesAt)})</span></p>
        <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}><Link className="btn p" href={href} data-testid="viva-start">{s.status === 'in_progress' ? 'Rejoin viva' : 'Take the viva'}</Link></div></>}
      {s?.status === 'done' && <p style={{ margin: 0 }}><b>Viva done.</b> <span className="ms">{s.score != null ? `Viva mark: ${s.score} / 10.` : 'Your mark appears when your faculty publish results.'}</span></p>}
      {v.practiceStatus !== 'done' && s?.status !== 'done' && s?.status !== 'missed' && <div><Link className="lnk" href={`${href}?practice=1`} data-testid="viva-practice">{v.practiceStatus ? 'Continue your practice viva' : 'Try a practice viva first'}</Link> <span className="ms">(not marked, your faculty don’t see it)</span></div>}
      {s?.status === 'missed' && <p style={{ margin: 0 }}><b>Viva missed.</b> <span className="ms">The window closed before it was taken. Your faculty can see this; raise a grievance if something went wrong.</span></p>}
    </section>
  );
}
