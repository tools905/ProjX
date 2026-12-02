'use client';
import { useEffect, useRef, useState } from 'react';
import { BLOOM_LEVELS } from '@projx/shared';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { ErrorCard, Loading, errText, useToast } from './ui';

interface Po { id: string; code: string; title: string }
interface Co { id?: string; code: string; statement: string; bloomLevel: string | null; status?: string; proposedBy?: string | null; links: Record<string, number> }
interface Data { course: { code: string; name: string }; pos: Po[]; cos: Co[]; canApprove: boolean; ownProposal: boolean; mode: 'approve' | 'propose' }

/** COs + CO-PO matrix (F-PROG-04). Faculty propose; admin approves (or edits, which approves). */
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
      toast(data!.mode === 'approve' ? 'Course outcomes saved and approved' : 'Sent to the programme admin for approval');
      onDone?.();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  async function approve() {
    setErr(''); setBusy(true);
    try { setData(await api<Data>(`/v1/courses/${courseId}/outcomes/approve`, json('POST'))); toast('Course outcomes approved'); onDone?.(); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }

  const pending = data.cos.filter((c) => c.status === 'proposed');
  const unmapped = cos.filter((c) => !Object.keys(c.links).length).map((c) => c.code);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {pending.length > 0 && (
        <div className="banner warn" role="status"><span>
          {data.mode === 'approve'
            ? data.ownProposal ? 'You proposed these outcomes, so another admin must approve them.' : `${pending.length} outcome${pending.length > 1 ? 's' : ''} proposed by ${pending[0].proposedBy ?? 'faculty'}. Check the matrix, then approve.`
            : 'Waiting for the programme admin to approve.'}
        </span></div>
      )}
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <CoGrid pos={data.pos} cos={cos} edit={edit} setCell={setCell} removeCo={removeCo} />
        <div className="cardfoot" style={{ padding: '12px 16px', marginTop: 0 }}>
          <button className="btn" onClick={add}>+ Add outcome</button>
          <span className="mlegend">Strength: click a cell or type 1, 2, 3 (0 clears)<span className="mcell m1">1</span><span className="mcell m2">2</span><span className="mcell m3">3</span></span>
        </div>
      </div>
      {unmapped.length > 0 && <p className="sub t-a" style={{ margin: 0 }}>{unmapped.join(', ')} {unmapped.length > 1 ? 'map' : 'maps'} to no PO yet. Each outcome needs at least one.</p>}
      <div className="acts">
        {data.canApprove && !dirty && <button className="btn p" onClick={approve} disabled={busy}>Approve {pending.length} outcome{pending.length > 1 ? 's' : ''}</button>}
        <button className={`btn ${dirty ? 'p' : ''}`} onClick={save} disabled={busy || !dirty || cos.some((c) => c.statement.trim().length < 5)}>
          {data.mode === 'approve' ? 'Save and approve' : 'Propose changes'}
        </button>
      </div>
    </div>
  );
}

function CoGrid({ pos, cos, edit, setCell, removeCo }: { pos: Po[]; cos: Co[]; edit: (i: number, p: Partial<Co>) => void; setCell: (i: number, po: string, v: number) => void; removeCo: (i: number) => void }) {
  const grid = useRef<HTMLTableElement>(null);
  const focusCell = (r: number, c: number) => grid.current?.querySelector<HTMLButtonElement>(`[data-cell="${r}-${c}"]`)?.focus();
  const onKey = (e: React.KeyboardEvent, r: number, c: number, poId: string) => {
    const k = e.key;
    if (['0', '1', '2', '3'].includes(k)) { setCell(r, poId, Number(k)); e.preventDefault(); }
    else if (k === 'ArrowRight') focusCell(r, Math.min(c + 1, pos.length - 1));
    else if (k === 'ArrowLeft') focusCell(r, Math.max(c - 1, 0));
    else if (k === 'ArrowDown') focusCell(Math.min(r + 1, cos.length - 1), c);
    else if (k === 'ArrowUp') focusCell(Math.max(r - 1, 0), c);
    else return;
    e.preventDefault();
  };
  return (
    <table className="tbl mtx" role="grid" aria-label="CO to PO matrix" ref={grid}>
      <thead><tr><th style={{ minWidth: 300 }}>Course outcome</th>{pos.map((p) => <th key={p.id} title={p.title} scope="col">{p.code}</th>)}<th /></tr></thead>
      <tbody>
        {cos.map((co, r) => (
          <tr key={r}>
            <td>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <b className="mono" style={{ minWidth: 34 }}>{co.code}</b>
                <input aria-label={`${co.code} statement`} placeholder="Students will be able to…" value={co.statement} onChange={(e) => edit(r, { statement: e.target.value })} style={{ flex: 1, height: 36 }} />
                <select aria-label={`${co.code} Bloom level`} value={co.bloomLevel ?? ''} onChange={(e) => edit(r, { bloomLevel: e.target.value || null })} style={{ height: 36, width: 120 }}>
                  <option value="">Level</option>{BLOOM_LEVELS.map((b) => <option key={b}>{b}</option>)}
                </select>
              </div>
            </td>
            {pos.map((p, c) => {
              const v = co.links[p.id] ?? 0;
              return (
                <td key={p.id}>
                  <button type="button" className={`mcell ${v ? 'm' + v : ''}`} data-cell={`${r}-${c}`}
                    aria-label={`${co.code} to ${p.code} strength ${v || 'none'}`} onKeyDown={(e) => onKey(e, r, c, p.id)} onClick={() => setCell(r, p.id, (v + 1) % 4)}>{v || '–'}</button>
                </td>
              );
            })}
            <td><button className="abtn icon del" aria-label={`Remove ${co.code}`} onClick={() => removeCo(r)}>✕</button></td>
          </tr>
        ))}
        {!cos.length && <tr><td colSpan={pos.length + 2}><span className="sub">No course outcomes yet. Add the first one.</span></td></tr>}
      </tbody>
    </table>
  );
}
