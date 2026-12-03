'use client';
import { useEffect, useState } from 'react';

/** Small, dependency-free charts: animated, hover for values, click to select. Colours come from the theme. */

export interface BarDatum { label: string; value: number; hint?: string; color?: string }

function useOn() {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(t); }, []);
  return on;
}

/** Vertical bars. `selected` + `onSelect` make bars toggle a filter. */
export function Bars({ data, max, unit = '', height = 200, selected, onSelect, label }: {
  data: BarDatum[]; max?: number; unit?: string; height?: number; selected?: number | null; onSelect?: (i: number | null) => void; label: string;
}) {
  const on = useOn();
  const [hover, setHover] = useState<number | null>(null);
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="chart" role="group" aria-label={label}>
      <div className="bars" style={{ height }}>
        {data.map((d, i) => {
          const h = top ? (d.value / top) * 100 : 0;
          const dim = selected != null && selected !== i;
          return (
            <button key={i} className={`cbar ${selected === i ? 'on' : ''}`} style={{ opacity: dim ? 0.35 : 1 }}
              aria-label={`${d.label}: ${d.value}${unit}${d.hint ? `, ${d.hint}` : ''}`} aria-pressed={onSelect ? selected === i : undefined}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              onClick={() => onSelect?.(selected === i ? null : i)} disabled={!onSelect} >
              {hover === i && <span className="tip"><b>{d.value}{unit}</b>{d.hint && <small>{d.hint}</small>}</span>}
              <span className="val">{d.value}{unit}</span>
              <i style={{ height: on ? `calc((100% - 18px) * ${Math.max(d.value ? 2 : 0, h) / 100})` : 0, background: d.color ?? 'var(--g)', transitionDelay: `${i * 40}ms` }} />
            </button>
          );
        })}
      </div>
      <div className="bars-x">{data.map((d, i) => <span key={i} title={d.label}>{d.label}</span>)}</div>
    </div>
  );
}

/** Horizontal bars with a value label: good for criteria names. Optional second series (e.g. model B). */
export function HBars({ rows, max = 100, unit = '%', label, legend }: {
  rows: { label: string; value: number | null; value2?: number | null; hint?: string }[]; max?: number; unit?: string; label: string; legend?: [string, string];
}) {
  const on = useOn();
  const [hover, setHover] = useState<number | null>(null);
  const w = (v: number | null | undefined) => (v == null || !max ? 0 : Math.max(0, Math.min(100, (v / max) * 100)));
  return (
    <div className="hbars" role="group" aria-label={label}>
      {legend && <div className="legend"><span><i style={{ background: 'var(--g)' }} />{legend[0]}</span><span><i style={{ background: 'var(--b)' }} />{legend[1]}</span></div>}
      {rows.map((r, i) => (
        <div key={i} className={`hrow ${hover === i ? 'on' : ''}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} tabIndex={0} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
          aria-label={`${r.label}: ${r.value ?? '—'}${unit}${r.value2 != null ? ` and ${r.value2}${unit}` : ''}`}>
          <span className="hl">{r.label}</span>
          <span className="ht">
            <span className="htrack"><i style={{ width: on ? `${w(r.value)}%` : 0, background: 'var(--g)', transitionDelay: `${i * 60}ms` }} /></span>
            {r.value2 !== undefined && <span className="htrack thin"><i style={{ width: on ? `${w(r.value2)}%` : 0, background: 'var(--b)', transitionDelay: `${i * 60 + 30}ms` }} /></span>}
          </span>
          <b className="mono hv">{r.value ?? '—'}{r.value != null ? unit : ''}{r.value2 != null ? <span className="ms"> / {r.value2}{unit}</span> : null}</b>
          {hover === i && r.hint && <span className="hhint ms">{r.hint}</span>}
        </div>
      ))}
    </div>
  );
}

/** Ring meter for one percentage. */
export function Meter({ pct, label, sub, color }: { pct: number | null; label: string; sub?: string; color?: string }) {
  const on = useOn();
  const r = 34, c = 2 * Math.PI * r, p = pct == null ? 0 : Math.max(0, Math.min(100, pct)) / 100;
  const tone = color ?? (p >= 0.7 ? 'var(--g)' : p >= 0.4 ? 'var(--a)' : 'var(--r)');
  return (
    <div className="meter2">
      <svg viewBox="0 0 80 80" width={80} height={80} aria-hidden>
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--s3)" strokeWidth="8" />
        <circle cx="40" cy="40" r={r} fill="none" stroke={tone} strokeWidth="8" strokeLinecap="round" transform="rotate(-90 40 40)" strokeDasharray={c} strokeDashoffset={on ? c * (1 - p) : c} style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)' }} />
        <text x="40" y="45" textAnchor="middle" className="mono" fill="var(--ink)" fontSize="16" fontWeight="600">{pct == null ? '—' : `${pct}%`}</text>
      </svg>
      <div><b>{label}</b>{sub && <div className="ms">{sub}</div>}</div>
    </div>
  );
}

/** A stacked progress bar (e.g. marked / marking / waiting). */
export function Stack({ parts, total, label }: { parts: { value: number; color: string; label: string }[]; total: number; label: string }) {
  const on = useOn();
  return (
    <div>
      <div className="stack" role="img" aria-label={`${label}: ${parts.map((p) => `${p.value} ${p.label}`).join(', ')} of ${total}`}>
        {parts.map((p, i) => <i key={i} title={`${p.value} ${p.label}`} style={{ width: on && total ? `${(p.value / total) * 100}%` : 0, background: p.color }} />)}
      </div>
      <div className="legend" style={{ marginTop: 8 }}>{parts.map((p, i) => <span key={i}><i style={{ background: p.color }} />{p.value} {p.label}</span>)}</div>
    </div>
  );
}
