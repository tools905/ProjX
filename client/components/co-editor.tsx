'use client';
import { useEffect, useRef, useState } from 'react';
import { BLOOM_LEVELS } from '@projx/shared';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { ErrorCard, Loading, errText, useToast } from './ui';

interface Po { id: string; code: string; title: string }
interface Co { id?: string; code: string; statement: string; bloomLevel: string | null; status?: string; proposedBy?: string | null; links: Record<string, number> }
interface Data { course: { code: string; name: string }; pos: Po[]; cos: Co[]; canApprove: boolean; ownProposal: boolean; mode: 'save' }

/**
 * COs + CO-PO matrix (F-PROG-04, F-PROG-12). Faculty on the course and the programme admin save directly; no approval step.
 * Each cell is the weightage (%) of the CO that goes to that PO; a mapped CO's weightages add up to 100 (4 Dec 2026).
 */
export function CoEditor({ courseId, onDone }: { courseId: string; onDone?: () => void }) {
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi<Data>(`/v1/courses/${courseId}/outcomes`);
  const [cos, setCos] = useState<Co[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (data) { setCos(data.cos); setDirty(false); } }, [data]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;

  const edit = (i: number, patch: Partial<Co>) => { setCos((c) => c.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); };
  const setCell = (i: number, poId: string, v: number) => {
    const links = { ...cos[i].links }; if (v) links[poId] = v; else delete links[poId];
    edit(i, { links });
  };
  const add = () => { setCos((c) => [...c, { code: `CO${c.length + 1}`, statement: '', bloomLevel: null, links: {} }]); setDirty(true); };
  const removeCo = (i: number) => { setCos((c) => c.filter((_, j) => j !== i).map((x, j) => ({ ...x, code: `CO${j + 1}` }))); setDirty(true); };

  async function save() {
    setErr(''); setBusy(true);
    try {
      const d = await api<Data>(`/v1/courses/${courseId}/outcomes`, json('PUT', { cos: cos.map(({ code, statement, bloomLevel, links }) => ({ code, statement, bloomLevel, links })) }));
      setData(d);
      toast('Course outcomes saved');
      onDone?.();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  async function approve() {
    setErr(''); setBusy(true);
    try { setData(await api<Data>(`/v1/courses/${courseId}/outcomes/approve`, json('POST'))); toast('Course outcomes confirmed'); onDone?.(); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }

  const pending = data.cos.filter((c) => c.status === 'proposed');
  const rowSum = (c: Co) => Object.values(c.links).reduce((n, v) => n + v, 0);
  const off = cos.filter((c) => Object.keys(c.links).length && rowSum(c) !== 100);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {pending.length > 0 && (
        <div className="banner warn" role="status"><span>
          {`${pending.length} outcome${pending.length > 1 ? 's were' : ' was'} left waiting for approval${pending[0].proposedBy ? ` (proposed by ${pending[0].proposedBy})` : ''}. Approval is no longer needed: check the matrix, then confirm.`}
        </span></div>
      )}
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
      {/* Simplified 5 Dec 2026: a plain list of outcomes; PO weightages are optional (CO/PO tracking is provisional). */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="co-list">
        {cos.map((co, r) => (
          <div key={r} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <b className="mono" style={{ minWidth: 40 }}>{co.code}</b>
            <input aria-label={`${co.code} statement`} className="in" placeholder="Students will be able to…" value={co.statement} onChange={(e) => edit(r, { statement: e.target.value })} style={{ flex: 1 }} />
            <button className="abtn icon del" aria-label={`Remove ${co.code}`} onClick={() => removeCo(r)}>✕</button>
          </div>
        ))}
        {!cos.length && <span className="sub">No course outcomes yet. Add the first one.</span>}
        <div><button className="btn" onClick={add}>+ Add outcome</button></div>
      </div>
      {data.pos.length > 0 && cos.length > 0 && (
        <details className="card" style={{ padding: 0 }} data-testid="po-mapping" open={cos.some((c) => Object.keys(c.links).length > 0)}>
          <summary style={{ cursor: 'pointer', padding: '12px 16px' }}><b>Map to programme outcomes</b> <span className="ms">(optional) · the weightage (%) of each outcome that goes to each PO; a row adds up to 100%</span></summary>
          <div style={{ overflowX: 'auto' }}><CoGrid pos={data.pos} cos={cos} edit={edit} setCell={setCell} removeCo={removeCo} compact /></div>
        </details>
      )}
      {off.length > 0 && <p className="sub t-r" role="alert" style={{ margin: 0 }}>{off.map((c) => `${c.code} adds up to ${rowSum(c)}%`).join(', ')}. Each outcome’s PO weightages must add up to 100%.</p>}

      <div className="acts">
        {data.canApprove && !dirty && <button className="btn p" onClick={approve} disabled={busy}>Confirm {pending.length} outcome{pending.length > 1 ? 's' : ''}</button>}
        <button className={`btn ${dirty ? 'p' : ''}`} onClick={save} disabled={busy || !dirty || off.length > 0 || cos.some((c) => c.statement.trim().length < 5)}>
          Save outcomes
        </button>
      </div>
    </div>
  );
}

function CoGrid({ pos, cos, edit, setCell, removeCo, compact }: { pos: Po[]; cos: Co[]; edit: (i: number, p: Partial<Co>) => void; setCell: (i: number, po: string, v: number) => void; removeCo: (i: number) => void; compact?: boolean }) {
  const grid = useRef<HTMLTableElement>(null);
  const focusCell = (r: number, c: number) => grid.current?.querySelector<HTMLInputElement>(`[data-cell="${r}-${c}"]`)?.focus();
  const onKey = (e: React.KeyboardEvent, r: number, c: number) => {
    const k = e.key;
    if (k === 'ArrowRight' && e.altKey) focusCell(r, Math.min(c + 1, pos.length - 1));
    else if (k === 'ArrowLeft' && e.altKey) focusCell(r, Math.max(c - 1, 0));
    else if (k === 'ArrowRight') return;
    else if (k === 'ArrowLeft') return;
    else if (k === 'ArrowDown') focusCell(Math.min(r + 1, cos.length - 1), c);
    else if (k === 'ArrowUp') focusCell(Math.max(r - 1, 0), c);
    else return;
    e.preventDefault();
  };
  return (
    <table className="tbl mtx" role="grid" aria-label="CO to PO matrix" ref={grid}>
      <thead><tr><th style={{ minWidth: 300 }}>Course outcome</th>{pos.map((p) => <th key={p.id} title={p.title} scope="col">{p.code} %</th>)}<th scope="col">Total</th><th /></tr></thead>
      <tbody>
        {cos.map((co, r) => (
          <tr key={r}>
            <td>
              {compact ? <span><b className="mono">{co.code}</b> <span className="ms">{co.statement}</span></span> : <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <b className="mono" style={{ minWidth: 34 }}>{co.code}</b>
                <input aria-label={`${co.code} statement`} placeholder="Students will be able to…" value={co.statement} onChange={(e) => edit(r, { statement: e.target.value })} style={{ flex: 1, height: 36 }} />
                <select aria-label={`${co.code} Bloom level`} value={co.bloomLevel ?? ''} onChange={(e) => edit(r, { bloomLevel: e.target.value || null })} style={{ height: 36, width: 120 }}>
                  <option value="">Level</option>{BLOOM_LEVELS.map((b) => <option key={b}>{b}</option>)}
                </select>
              </div>}
            </td>
            {pos.map((p, c) => {
              const v = co.links[p.id] ?? 0;
              return (
                <td key={p.id}>
                  <input className="in mono" type="number" min={0} max={100} step={5} data-cell={`${r}-${c}`} placeholder="–" value={v || ''} style={{ width: 64, height: 34, padding: '0 6px', textAlign: 'right' }}
                    aria-label={`${co.code} to ${p.code} weightage`} onKeyDown={(e) => onKey(e, r, c)}
                    onChange={(e) => setCell(r, p.id, Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))))} />
                </td>
              );
            })}
            {(() => { const t = Object.values(co.links).reduce((n, v) => n + v, 0); return <td className={`mono ${t === 100 ? 't-g' : t ? 't-r' : 'ms'}`} data-testid={`co-total-${co.code}`}>{t ? `${t}%` : '–'}</td>; })()}
            <td>{!compact && <button className="abtn icon del" aria-label={`Remove ${co.code}`} onClick={() => removeCo(r)}>✕</button>}</td>
          </tr>
        ))}
        {!cos.length && <tr><td colSpan={pos.length + 3}><span className="sub">No course outcomes yet. Add the first one.</span></td></tr>}
      </tbody>
    </table>
  );
}
