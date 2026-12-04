'use client';
import { useEffect, useRef, useState } from 'react';
import { GUIDE_QUESTIONS, UNDERSTANDING_QUESTIONS, type GuideInput } from '@projx/shared';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { errText } from './ui';

export type Suggestions = Record<string, { value: unknown; source: string }>;
/** AI / past-assessment suggestions for this assessment. Empty when there are none. */
export function useSuggestions(id: string, deps: unknown[] = []) {
  const { data, reload } = useApi<{ items: Suggestions }>(`/v1/assessments/${id}/suggestions`);
  const key = JSON.stringify(deps);
  useEffect(() => { reload(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return data?.items ?? {};
}

/** One suggestion line under an input. Renders nothing when there is no suggestion or it already matches. */
export function Suggest({ s, current, show, onUse }: { s?: { value: unknown; source: string }; current: unknown; show?: (v: unknown) => string; onUse: (v: unknown) => void }) {
  if (!s || JSON.stringify(s.value) === JSON.stringify(current)) return null;
  const text = show ? show(s.value) : String(s.value);
  return (
    <div className="ms" data-testid="suggestion" style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginTop: 4 }}>
      <span style={{ flex: 1 }}>Suggested: <span style={{ color: 'var(--ink2)' }}>{text.length > 220 ? `${text.slice(0, 220)}…` : text}</span></span>
      <button type="button" className="lnk" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => onUse(s.value)}>{current !== '' && current != null ? 'Replace mine' : 'Use'}</button>
    </div>
  );
}

interface Crit { id: string; name: string; marks: number; description: string; guide: GuideInput }
interface Props {
  id: string; live: boolean; criteria: Crit[]; understanding: Record<string, string>; threshold: number; penalty: number;
  onIssues: (issues: { step: 1 | 2 | 3 | 4; message: string }[]) => void;
  /** Lets the builder save any unsent typing before it moves to another step (so Publish sees it). */
  register?: (flush: () => Promise<unknown>) => void;
}

/** Longest text the API accepts per field (packages/shared pilot.ts); longer text would make the whole save fail. */
const MAX_UNDERSTANDING: Record<string, number> = { summary: 3000, notes: 3000 };
const maxFor = (key: string) => MAX_UNDERSTANDING[key] ?? 1500;
const clip = (o: Record<string, string | undefined>, max: (k: string) => number) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v!.slice(0, max(k))]));
const whole = (n: number, lo: number, hi: number, fallback: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback);

/**
 * "How you'll judge it": the source of truth the AI marks every project against (frozen at publish).
 * Saves as you type. One card per criterion; every question can be skipped except the project summary.
 */
export function JudgeStep({ id, live, criteria, understanding, threshold, penalty, onIssues, register }: Props) {
  const [u, setU] = useState<Record<string, string>>(understanding);
  const [guides, setGuides] = useState<Record<string, GuideInput>>(Object.fromEntries(criteria.map((c) => [c.id, c.guide ?? {}])));
  const [sim, setSim] = useState({ threshold, penalty });
  const [open, setOpen] = useState<string | null>(criteria[0]?.id ?? null);
  const [state, setState] = useState('');
  const sug = useSuggestions(id);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ u, guides, sim });
  latest.current = { u, guides, sim };

  const dirty = useRef(false);
  const running = useRef<Promise<unknown>>(Promise.resolve());

  /** Sends the current answers now. Never cancelled: leaving the step must not drop what was typed. */
  const send = (keepalive = false) => {
    clearTimeout(timer.current);
    if (live || !dirty.current) return running.current;
    dirty.current = false;
    const { u, guides, sim } = latest.current;
    const body = {
      understanding: clip(Object.fromEntries(UNDERSTANDING_QUESTIONS.map((q) => [q.key, u[q.key]])), maxFor),
      guides: Object.entries(guides).filter(([cid]) => criteria.some((c) => c.id === cid)).map(([criterionId, guide]) => ({ criterionId, guide: clip(guide as Record<string, string>, () => 1500) })),
      similarityThreshold: whole(sim.threshold, 10, 100, threshold), similarityPenaltyPct: whole(sim.penalty, 0, 100, penalty),
    };
    const run = running.current.catch(() => undefined).then(async () => {
      try {
        const r = await api<{ issues: Props extends { onIssues: (i: infer I) => void } ? I : never }>(`/v1/assessments/${id}/judging`, { ...json('PUT', body), keepalive });
        setState('Saved'); onIssues(r.issues);
      } catch (e) { dirty.current = true; setState(`Not saved: ${errText(e)}`); throw e; }
    });
    running.current = run;
    return run;
  };
  const save = () => {
    if (live) return;
    dirty.current = true;
    clearTimeout(timer.current);
    setState('Saving…');
    timer.current = setTimeout(() => { void send().catch(() => undefined); }, 700);
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    register?.(() => sendRef.current().catch(() => undefined));
    // Leaving the step (or the page) sends unsaved typing instead of dropping it.
    const leave = () => { void sendRef.current(true).catch(() => undefined); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); register?.(async () => {}); leave(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setUnd = (k: string, v: string) => { setU((x) => ({ ...x, [k]: v.slice(0, maxFor(k)) })); save(); };
  const setGuide = (cid: string, k: string, v: string) => { setGuides((g) => ({ ...g, [cid]: { ...g[cid], [k]: v.slice(0, 1500) } })); save(); };
  const filled = (cid: string) => Object.values(guides[cid] ?? {}).filter((x) => x && String(x).trim()).length;

  return (
    <>
      <div className="ch"><p className="sub" style={{ margin: 0 }}>The AI marks every project only against what you write here, one project at a time. The more specific you are, the fairer and more consistent the marking.</p>
        <span className="ms" role="status" data-testid="judge-state">{state}</span></div>
      {live && <div className="banner"><span>Locked because students can see this assessment. When you uphold a grievance, your ruling is added as a clarification.</span></div>}

      <section className="card" style={{ background: 'var(--s2)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ margin: 0 }}>The project</h2>
        {UNDERSTANDING_QUESTIONS.map((q) => (
          <div key={q.key}>
            <label className="lbl" htmlFor={`u-${q.key}`}>{q.label}{q.key === 'summary' ? ' *' : ''}</label>
            <textarea id={`u-${q.key}`} className="in" rows={q.key === 'summary' || q.key === 'notes' ? 3 : 2} disabled={live} maxLength={maxFor(q.key)} placeholder={q.hint} value={u[q.key] ?? ''} onChange={(e) => setUnd(q.key, e.target.value)} />
            {!live && <Suggest s={sug[`understanding.${q.key}`]} current={u[q.key] ?? ''} onUse={(v) => setUnd(q.key, String(v))} />}
          </div>
        ))}
      </section>

      {criteria.map((c, i) => (
        <section key={c.id} className="card" data-testid="judge-criterion" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button type="button" className="ch" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit' }} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
            <b>{i + 1}. {c.name} <span className="ms">({c.marks} marks)</span></b>
            <span className="ms">{filled(c.id) ? `${filled(c.id)} of ${GUIDE_QUESTIONS.length} answered` : 'Not answered yet'} {open === c.id ? '▴' : '▾'}</span>
          </button>
          {open === c.id && <>
            {c.description && <p className="ms" style={{ margin: 0 }}>{c.description}</p>}
            {GUIDE_QUESTIONS.map((q) => (
              <div key={q.key}>
                <label className="lbl" htmlFor={`g-${c.id}-${q.key}`}>{q.label}</label>
                <textarea id={`g-${c.id}-${q.key}`} aria-label={`${c.name}: ${q.label}`} className="in" rows={2} disabled={live} maxLength={1500} placeholder={q.hint} value={guides[c.id]?.[q.key] ?? ''} onChange={(e) => setGuide(c.id, q.key, e.target.value)} />
                {!live && <Suggest s={sug[`guide.${c.id}.${q.key}`]} current={guides[c.id]?.[q.key] ?? ''} onUse={(v) => setGuide(c.id, q.key, String(v))} />}
              </div>
            ))}
            {i < criteria.length - 1 && <button type="button" className="btn" style={{ alignSelf: 'flex-end' }} onClick={() => setOpen(criteria[i + 1]!.id)}>Next criterion</button>}
          </>}
        </section>
      ))}
      {!criteria.length && <div className="banner warn"><span>Add the rubric first (step 2). Then describe how you judge each criterion here.</span></div>}

      <section className="card" style={{ background: 'var(--s2)' }}>
        <h2 style={{ marginTop: 0 }}>Copying between projects</h2>
        <p className="ms" style={{ marginTop: 0 }}>This is the only check that compares projects. Above the threshold, the penalty comes off the total automatically. You can still change a score.</p>
        <div className="grid g2">
          <label className="lbl">Matching text threshold (%)<input className="in mono" type="number" min={10} max={100} disabled={live} value={sim.threshold} onChange={(e) => { setSim((s) => ({ ...s, threshold: Number(e.target.value) })); save(); }} /></label>
          <label className="lbl">Penalty (% off the total)<input className="in mono" type="number" min={0} max={100} disabled={live} value={sim.penalty} onChange={(e) => { setSim((s) => ({ ...s, penalty: Number(e.target.value) })); save(); }} /></label>
        </div>
        {!live && <Suggest s={sug.similarity} current={{ threshold: sim.threshold, penalty: sim.penalty }} show={(v) => { const x = v as { threshold: number; penalty: number }; return `${x.threshold}% threshold, ${x.penalty}% penalty`; }}
          onUse={(v) => { const x = v as { threshold: number; penalty: number }; setSim({ threshold: x.threshold, penalty: x.penalty }); save(); }} />}
      </section>
    </>
  );
}
