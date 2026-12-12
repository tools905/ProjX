'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiFailure } from '@/lib/api';

// ---------- toast ----------
const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState('');
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback((m: string) => { setMsg(m); clearTimeout(t.current); t.current = setTimeout(() => setMsg(''), 3200); }, []);
  return <ToastCtx.Provider value={show}>{children}<div className="toast" role="status" style={{ opacity: msg ? 1 : 0, pointerEvents: 'none' }}>{msg}</div></ToastCtx.Provider>;
}

export const errText = (e: unknown) => (e instanceof ApiFailure || e instanceof Error ? e.message : 'Something went wrong.');

// ---------- drawer (prototype .hbx) ----------
export function Drawer({ title, sub, onClose, children, footer, head, wide }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; head?: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return (
    <>
      <div className="hbx-veil" onClick={onClose} />
      <aside className={`hbx ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="hbx-head"><div><h2>{title}</h2>{sub && <p className="sub">{sub}</p>}</div><div className="hbx-tools">{head}<button className="ib" aria-label="Close" onClick={onClose}>✕</button></div></div>
        <div className="hbx-body">{children}</div>
        {footer && <div className="cardfoot" style={{ padding: '14px 24px', marginTop: 0 }}>{footer}</div>}
      </aside>
    </>
  );
}

// ---------- modal ----------
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [onClose]);
  return <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}><div className="card" role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2><div style={{ marginTop: 14 }}>{children}</div></div></div>;
}

/** Inline confirm: returns a function that opens the confirm modal and resolves true/false. */
export function useConfirm() {
  const [state, setState] = useState<{ text: string; action: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const confirm = (text: string, action: string, danger = false) => new Promise<boolean>((resolve) => setState({ text, action, danger, resolve }));
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  const node = state && (
    <Modal title="Are you sure?" onClose={() => close(false)}>
      <p style={{ margin: 0 }}>{state.text}</p>
      <div className="acts" style={{ marginTop: 18 }}><button className="btn" onClick={() => close(false)}>Cancel</button><button className={`btn ${state.danger ? 'dfill' : 'p'}`} onClick={() => close(true)}>{state.action}</button></div>
    </Modal>
  );
  return { confirm, node };
}

// ---------- page states ----------
export function Loading({ label = 'Loading…' }: { label?: string }) { return <div className="card" role="status"><span className="sub">{label}</span></div>; }
export function ErrorCard({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="card" role="alert"><b>Couldn't load this.</b><p className="sub">{errText(error)}</p>{retry && <button className="btn" style={{ marginTop: 10 }} onClick={retry}>Try again</button>}</div>;
}
export function Field({ label, id, children, hint }: { label: string; id: string; children: React.ReactNode; hint?: string }) {
  return <div><label className="lbl" htmlFor={id}>{label}</label>{children}{hint && <small className="ms" style={{ display: 'block', marginTop: 4 }}>{hint}</small>}</div>;
}

// ---------- info icon (12 Dec 2026): long help text sits behind an "i", shown on hover, focus or click ----------
export function Info({ children, label = 'More information' }: { children: React.ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="infoi" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-label={label} aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open); }} onBlur={() => setOpen(false)}>i</button>
      {open && <span role="tooltip" className="infotip">{children}</span>}
    </span>
  );
}
