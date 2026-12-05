'use client';
import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A row of cards you can swipe (touch, trackpad), drag (mouse), or move with the arrows, dots/tabs and ← → keys.
 * Built on native scroll-snap, so it stays smooth and accessible. `tabs` shows named chips instead of dots.
 */
export function Swipe({ children, label, tabs, full = false }: { children: ReactNode; label: string; tabs?: string[]; full?: boolean }) {
  const items = Children.toArray(children);
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [fits, setFits] = useState(true);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const go = useCallback((n: number) => {
    const t = track.current; const el = t?.children[Math.max(0, Math.min(items.length - 1, n))] as HTMLElement | undefined;
    if (t && el) t.scrollTo({ left: el.offsetLeft - t.offsetLeft, behavior: 'smooth' });
  }, [items.length]);

  const nearest = () => {
    const t = track.current; if (!t) return 0;
    const kids = [...t.children] as HTMLElement[];
    let best = 0, dist = Infinity;
    kids.forEach((k, i) => { const d = Math.abs(k.offsetLeft - t.offsetLeft - t.scrollLeft); if (d < dist) { dist = d; best = i; } });
    return best;
  };
  const onScroll = () => {
    const t = track.current; if (!t) return;
    const kids = [...t.children] as HTMLElement[];
    let best = 0, dist = Infinity;
    kids.forEach((k, i) => { const d = Math.abs(k.offsetLeft - t.offsetLeft - t.scrollLeft); if (d < dist) { dist = d; best = i; } });
    // At the far right edge the last card may never reach the left: treat the end as the last card.
    const fit = t.scrollWidth <= t.clientWidth + 4;
    if (!fit && t.scrollLeft > 0 && t.scrollLeft + t.clientWidth >= t.scrollWidth - 4) best = kids.length - 1;
    setFits(fit);
    setAt(fit ? 0 : best);
  };
  useEffect(() => {
    onScroll();
    const ro = new ResizeObserver(() => onScroll());
    if (track.current) ro.observe(track.current);
    return () => ro.disconnect();
  }, [items.length]);

  // Mouse drag (touch and trackpads already swipe natively).
  const down = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !track.current) return;
    drag.current = { x: e.clientX, left: track.current.scrollLeft, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current, t = track.current; if (!d || !t) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 6) { d.moved = true; t.classList.add('dragging'); }
    if (d.moved) t.scrollLeft = d.left - dx;
  };
  const up = () => {
    const d = drag.current, t = track.current; drag.current = null; if (!d || !t || !d.moved) return;
    t.classList.remove('dragging');
    // Snap to the card the drag ended on, nudged one way if the drag was short but deliberate.
    const delta = t.scrollLeft - d.left;
    const start = at;
    onScroll();
    go(Math.abs(delta) > 40 && Math.abs(delta) < 200 ? start + Math.sign(delta) : nearest());
    // Swallow the click that ends a drag so a card isn't opened by accident.
    t.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); }, { capture: true, once: true });
  };

  if (!items.length) return null;
  const many = items.length > 1 && !fits;
  return (
    <div className="sw" aria-roledescription="carousel" aria-label={label}>
      {tabs && many && (
        <div className="sw-tabs" role="tablist">
          {tabs.map((t, i) => <button key={i} role="tab" aria-selected={i === at} className={i === at ? 'on' : ''} onClick={() => go(i)}>{t}</button>)}
        </div>
      )}
      <div ref={track} className={`sw-track ${full ? 'full' : ''}`} tabIndex={0} onScroll={onScroll}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); } }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
        {items.map((c, i) => <div key={i} className="sw-item" aria-roledescription="slide" aria-label={`${i + 1} of ${items.length}`} style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }}>{c}</div>)}
      </div>
      {many && (
        <div className="sw-ctl">
          <button className="abtn icon" aria-label="Previous" disabled={at === 0} onClick={() => go(at - 1)}>←</button>
          {!tabs && <div className="sw-dots">{items.map((_, i) => <button key={i} aria-label={`Go to ${i + 1}`} className={i === at ? 'on' : ''} onClick={() => go(i)} />)}</div>}
          {tabs && <span className="ms">{at + 1} of {items.length}</span>}
          <button className="abtn icon" aria-label="Next" disabled={at === items.length - 1} onClick={() => go(at + 1)}>→</button>
        </div>
      )}
    </div>
  );
}

/** Counts up from 0 to `to` once, for numbers that should feel alive. */
export function CountUp({ to, decimals = 0, ms = 700 }: { to: number; decimals?: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(to); return; }
    // Animation frames pause in background tabs: a hidden tab shows the value at once, and a timer always lands it,
    // so a student never sees 0 for a real mark (found 5 Dec 2026).
    if (typeof document !== 'undefined' && document.hidden) { setV(to); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / ms); setV(to * (1 - (1 - p) ** 3)); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    const done = setTimeout(() => { cancelAnimationFrame(raf); setV(to); }, ms + 150);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [to, ms]);
  return <>{v.toFixed(decimals)}</>;
}

const tone = (pct: number) => (pct >= 0.7 ? 'var(--g)' : pct >= 0.4 ? 'var(--a)' : 'var(--r)');
const dec = (n: number) => (Number.isInteger(n) ? 0 : 1);

/** Animated score ring. */
export function ScoreRing({ value, max, size = 132, testId }: { value: number; max: number; size?: number; testId?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 16); return () => clearTimeout(t); }, []);
  const r = 52, c = 2 * Math.PI * r, pct = max ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--s3)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={tone(pct)} strokeWidth="10" strokeLinecap="round" transform="rotate(-90 60 60)"
          strokeDasharray={c} strokeDashoffset={on ? c * (1 - pct) : c} style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="ring-in">
        <b className="mono" data-testid={testId} style={{ fontSize: size * 0.26 }}><CountUp to={value} decimals={dec(value)} /></b>
        <span className="ms">of {max}</span>
      </div>
    </div>
  );
}

/** Animated horizontal bar for one mark. */
export function Bar({ value, max }: { value: number; max: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 16); return () => clearTimeout(t); }, []);
  const pct = max ? Math.max(0, Math.min(1, value / max)) : 0;
  return <div className="sbar" role="img" aria-label={`${value} out of ${max}`}><i style={{ width: on ? `${pct * 100}%` : 0, background: tone(pct) }} /></div>;
}
