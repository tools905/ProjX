'use client';
import { useEffect, useRef, useState } from 'react';
import { DELIVERABLE_KIND_LABEL, FILE_TYPES, type FileType } from '@projx/shared';
import { api } from '@/lib/api';
import { json } from '@/lib/hooks';
import { Modal, errText } from './ui';

export type Kind = keyof typeof DELIVERABLE_KIND_LABEL;
export interface Item { id?: string; kind: Kind; label: string; help: string; required: boolean; config: Record<string, unknown> }

const NEW: Record<Kind, Omit<Item, 'kind'>> = {
  file: { label: 'Project files', help: '', required: true, config: { types: ['pdf', 'docx', 'zip'], maxMb: 50, maxFiles: 5 } },
  repo: { label: 'Code repository', help: 'A public GitHub repository.', required: false, config: {} },
  url: { label: 'Link', help: 'e.g. a deployed app, demo video or design file.', required: false, config: {} },
  text: { label: 'Short answer', help: '', required: true, config: { long: false, maxWords: null } },
};

/**
 * "What students submit", set up like form fields (decision 2 Dec 2026).
 * Drafts save as you type. Once published, changes are saved with a reason, and students who already submitted are told if something new is required.
 */
export function DeliverablesEditor<T extends { deliverables: Item[] }>({ assessmentId, items, live, onSaved }: { assessmentId: string; items: Item[]; live: boolean; onSaved: (d: T & { flagged?: number }) => void }) {
  const [rows, setRows] = useState<Item[]>(items);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<'' | 'saving' | 'saved'>('');
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const edits = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { if (!dirty) setRows(items); }, [items, dirty]);

  async function save(next: Item[], reason?: string) {
    const n = edits.current;
    setState('saving'); setErr('');
    try {
      const d = await api<T & { flagged?: number }>(`/v1/assessments/${assessmentId}/deliverables`, json('PUT', { items: next, reason }));
      if (n === edits.current) { setRows(d.deliverables); setDirty(false); }
      else setRows((cur) => cur.map((r, i) => (r.id ? r : { ...r, id: d.deliverables[i]?.id }))); // keep typing; adopt new ids
      setState('saved'); setAsk(false); onSaved(d);
    } catch (e) { setErr(errText(e)); setState(''); }
  }
  const change = (next: Item[]) => {
    setRows(next); setDirty(true); edits.current++;
    if (live) return;
    clearTimeout(timer.current);
    if (next.every((r) => r.label.trim())) timer.current = setTimeout(() => save(next), 700);
  };
  const set = (i: number, p: Partial<Item>) => change(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const cfg = (i: number, p: Record<string, unknown>) => set(i, { config: { ...rows[i]!.config, ...p } });
  const move = (i: number, d: -1 | 1) => { const next = [...rows]; [next[i], next[i + d]] = [next[i + d]!, next[i]!]; change(next); };

  return (
    <div data-testid="deliverables">
      <div className="ch" style={{ marginBottom: 6 }}>
        <span className="lbl" style={{ margin: 0 }}>What students submit</span>
        <span className="ms" role="status">{state === 'saving' ? 'Saving…' : state === 'saved' && !dirty ? 'Saved' : ''}</span>
      </div>
      {live && <p className="ms" style={{ marginTop: 0 }}>Students can see this list. Changes need a reason. If you make something new required, students who already submitted are emailed.</p>}
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.map((r, i) => (
          <div key={r.id ?? `new-${i}`} className="fb" data-testid="deliverable" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="pill n">{DELIVERABLE_KIND_LABEL[r.kind]}</span>
              <input className="in" style={{ flex: '1 1 200px' }} aria-label={`Item ${i + 1} name`} value={r.label} onChange={(e) => set(i, { label: e.target.value })} />
              <label className="tog" style={{ whiteSpace: 'nowrap' }}><input type="checkbox" aria-label={`Item ${i + 1} required`} checked={r.required} onChange={(e) => set(i, { required: e.target.checked })} /><span />Required</label>
              <button className="abtn icon" aria-label={`Move item ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button className="abtn icon" aria-label={`Move item ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button className="abtn icon del" aria-label={`Remove item ${i + 1}`} disabled={rows.length === 1} onClick={() => change(rows.filter((_, j) => j !== i))}>✕</button>
            </div>
            <input className="in" aria-label={`Item ${i + 1} instructions`} placeholder="Instructions for students (optional)" value={r.help} onChange={(e) => set(i, { help: e.target.value })} />
            {r.kind === 'file' && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <div className="chips">{(Object.keys(FILE_TYPES) as FileType[]).map((t) => {
                  const types = r.config.types as FileType[];
                  const on = types.includes(t);
                  return <button key={t} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={on && types.length === 1} onClick={() => cfg(i, { types: on ? types.filter((x) => x !== t) : [...types, t] })}>{FILE_TYPES[t]}</button>;
                })}</div>
                <span className="ms">Up to</span>
                <select className="in" style={{ width: 'auto' }} aria-label={`Item ${i + 1} number of files`} value={r.config.maxFiles as number} onChange={(e) => cfg(i, { maxFiles: Number(e.target.value) })}>{[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n} file{n > 1 ? 's' : ''}</option>)}</select>
                <select className="in" style={{ width: 'auto' }} aria-label={`Item ${i + 1} size limit`} value={r.config.maxMb as number} onChange={(e) => cfg(i, { maxMb: Number(e.target.value) })}>{[5, 10, 25, 50].map((n) => <option key={n} value={n}>{n} MB each</option>)}</select>
              </div>
            )}
            {r.kind === 'text' && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <select className="in" style={{ width: 'auto' }} aria-label={`Item ${i + 1} answer length`} value={r.config.long ? 'long' : 'short'} onChange={(e) => cfg(i, { long: e.target.value === 'long' })}><option value="short">One line</option><option value="long">Paragraphs</option></select>
                <span className="ms">Word limit</span>
                <input className="in mono" style={{ width: 90 }} type="number" min={10} max={5000} aria-label={`Item ${i + 1} word limit`} placeholder="None" value={(r.config.maxWords as number | null) ?? ''} onChange={(e) => cfg(i, { maxWords: e.target.value ? Number(e.target.value) : null })} />
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="chips" style={{ marginTop: 10 }}>
        {(Object.keys(NEW) as Kind[]).map((k) => <button key={k} type="button" className="chip" onClick={() => change([...rows, { kind: k, ...NEW[k], config: { ...NEW[k].config } }])}>+ {DELIVERABLE_KIND_LABEL[k]}</button>)}
      </div>
      {live && dirty && <div className="acts" style={{ marginTop: 10 }}><button className="btn" onClick={() => { setRows(items); setDirty(false); }}>Undo</button><button className="btn p" disabled={rows.some((r) => !r.label.trim())} onClick={() => setAsk(true)}>Save what to submit</button></div>}
      {ask && <Reason onClose={() => setAsk(false)} onSubmit={(r) => save(rows, r)} />}
    </div>
  );
}

function Reason({ onClose, onSubmit }: { onClose: () => void; onSubmit: (r: string) => void }) {
  const [r, setR] = useState('');
  return (
    <Modal title="Why are you changing what students submit?" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}>Your reason is kept with the change.</p>
      <textarea aria-label="Reason for the change" className="in" rows={3} value={r} onChange={(e) => setR(e.target.value)} placeholder="e.g. Added a short reflection after the class discussion" />
      <div className="acts" style={{ marginTop: 14 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={r.trim().length < 5} onClick={() => onSubmit(r.trim())}>Save change</button></div>
    </Modal>
  );
}
