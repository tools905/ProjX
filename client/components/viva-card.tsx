'use client';
import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { countdown } from '@/lib/format';

export interface VivaInfo {
  enabled: boolean; lengthMin?: number; questions?: number; requireCamera?: boolean; weightPct?: number; mode?: 'live' | 'browser';
  session?: { status: 'scheduled' | 'open' | 'in_progress' | 'done' | 'missed' | 'superseded'; opensAt: string; closesAt: string; consented: boolean; startedAt: string | null; endedAt: string | null; answered: number; score: number | null } | null;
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
      {!s && <p className="ms" style={{ margin: 0 }}>After your team submits, a short spoken viva opens 24 hours later and stays open for 24 hours. About {v.lengthMin} minutes, camera on, one attempt. It is {v.weightPct}% of your mark.</p>}
      {s?.status === 'scheduled' && <><p style={{ margin: 0 }}><b>Opens {vivaWhen(s.opensAt)}</b> <span className="ms">({countdown(s.opensAt)})</span></p>
        <p className="ms" style={{ margin: 0 }}>Open for 24 hours after that. You get an email when it opens.</p></>}
      {(s?.status === 'open' || s?.status === 'in_progress') && <><p style={{ margin: 0 }}><b>Open now</b> <span className="ms">until {vivaWhen(s.closesAt)} ({countdown(s.closesAt)})</span></p>
        <div className="acts" style={{ justifyContent: 'flex-start', margin: 0 }}><Link className="btn p" href={href} data-testid="viva-start">{s.status === 'in_progress' ? 'Rejoin viva' : 'Take the viva'}</Link></div></>}
      {s?.status === 'done' && <p style={{ margin: 0 }}><b>Viva done.</b> <span className="ms">{s.score != null ? `Viva mark: ${s.score} / 10.` : 'Your mark appears when your faculty publish results.'}</span></p>}
      {s?.status === 'missed' && <p style={{ margin: 0 }}><b>Viva missed.</b> <span className="ms">The window closed before it was taken. Your faculty can see this; raise a grievance if something went wrong.</span></p>}
    </section>
  );
}
