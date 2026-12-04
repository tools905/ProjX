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

// ================= Redesign charts (4 Dec 2026) =================

/** Donut with a number in the middle and a clickable legend. Parts with value 0 still show in the legend. */
export function Donut({ parts, total, label, size = 150 }: { parts: { label: string; value: number; color: string; href?: string }[]; total: number; label: string; size?: number }) {
  const on = useOn();
  const r = 48, c = 2 * Math.PI * r;
  const sum = parts.reduce((n, p) => n + p.value, 0);
  let at = 0;
  return (
    <div className="xdonut">
      <div className="ctr" style={{ width: size, height: size }} role="img" aria-label={`${total} ${label}: ${parts.map((p) => `${p.value} ${p.label}`).join(', ')}`}>
        <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden>
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--s3)" strokeWidth="12" />
          {sum > 0 && parts.filter((p) => p.value > 0).map((p) => {
            const len = (p.value / sum) * c, gap = parts.filter((x) => x.value > 0).length > 1 ? 2 : 0;
            const el = <circle key={p.label} cx="60" cy="60" r={r} fill="none" stroke={p.color} strokeWidth="12" transform="rotate(-90 60 60)"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={on ? -at : c} style={{ transition: 'stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1)' }} />;
            at += len; return el;
          })}
        </svg>
        <div><b className="mono">{total}</b><span className="ms">{label}</span></div>
      </div>
      <div className="leg">{parts.map((p) => {
        const row = <><i style={{ background: p.color }} /><span>{p.label}</span><span>{p.value}</span></>;
        return p.href ? <a key={p.label} href={p.href}>{row}</a> : <a key={p.label} role="presentation">{row}</a>;
      })}</div>
    </div>
  );
}

/** Two bars per group (e.g. average mark and pass rate per assessment), 0–100 axis. */
export function GroupedBars({ groups, series, height = 150, label }: { groups: { label: string; values: (number | null)[] }[]; series: { label: string; color: string }[]; height?: number; label: string }) {
  const on = useOn();
  const ticks = [0, 20, 40, 60, 80, 100];
  return (
    <div className="xgbars" role="group" aria-label={label}>
      <div className="plot" style={{ height }}>
        <div className="yax">{ticks.map((t) => <span key={t} style={{ bottom: `${t}%` }}>{t}%</span>)}</div>
        <div className="area">
          {ticks.slice(1).map((t) => <i key={t} className="grid" style={{ bottom: `${t}%` }} />)}
          <div className="groups">{groups.map((g) => (
            <div key={g.label} className="grp">{g.values.map((v, i) => (
              <div key={i} className="bar" title={`${g.label} · ${series[i]?.label}: ${v == null ? '—' : `${v}%`}`}
                style={{ height: on && v != null ? `${Math.max(0, Math.min(100, v))}%` : 0, background: series[i]?.color }}>
                {v != null && <span>{v}%</span>}
              </div>
            ))}</div>
          ))}</div>
        </div>
      </div>
      <div className="xl">{groups.map((g) => <span key={g.label} title={g.label}>{g.label}</span>)}</div>
    </div>
  );
}

/** Area line of marks over time (0–max). */
export function Trend({ points, max = 10, height = 130, label }: { points: { x: string; y: number }[]; max?: number; height?: number; label: string }) {
  const w = 300, h = 120, pl = 26, pb = 18;
  const xs = (i: number) => pl + (points.length > 1 ? (i / (points.length - 1)) * (w - pl - 8) : (w - pl) / 2);
  const ys = (v: number) => 6 + (1 - v / max) * (h - pb - 6);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${xs(i)},${ys(p.y)}`).join(' ');
  const flat = points.length === 1 ? `M${pl},${ys(points[0]!.y)} L${w - 8},${ys(points[0]!.y)}` : line;
  const area = points.length ? `${flat} L${points.length === 1 ? w - 8 : xs(points.length - 1)},${h - pb} L${points.length === 1 ? pl : xs(0)},${h - pb} Z` : '';
  const ticks = [0, max * 0.2, max * 0.4, max * 0.6, max * 0.8, max];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={height} role="img" aria-label={`${label}: ${points.map((p) => `${p.x} ${p.y}`).join(', ') || 'no data'}`}>
      <defs><linearGradient id="trendfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--g)" stopOpacity=".45" /><stop offset="1" stopColor="var(--g)" stopOpacity="0" /></linearGradient></defs>
      {ticks.map((t) => <text key={t} x={pl - 6} y={ys(t) + 3} textAnchor="end" fontSize="9" fill="var(--ink3)">{Math.round(t)}</text>)}
      {points.length > 0 && <>
        <path d={area} fill="url(#trendfill)" />
        <path d={flat} fill="none" stroke="var(--g)" strokeWidth="1.6" />
        <circle cx={points.length === 1 ? w - 8 : xs(points.length - 1)} cy={ys(points[points.length - 1]!.y)} r="3.5" fill="var(--g)" />
      </>}
      {points.length > 0 && <text x={points.length === 1 ? w - 8 : xs(points.length - 1)} y={h - 4} textAnchor="end" fontSize="9" fill="var(--ink3)">{points[points.length - 1]!.x}</text>}
    </svg>
  );
}

/** Green score ring with "/max" under the number (student Home and Grades). */
export function GreenRing({ value, max, size = 76, stroke = 9 }: { value: number; max: number; size?: number; stroke?: number }) {
  const on = useOn();
  const r = 50 - stroke / 2, c = 2 * Math.PI * r, pct = max ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${value} out of ${max}`}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--s3)" strokeWidth={stroke} />
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--g)" strokeWidth={stroke} strokeLinecap="round" transform="rotate(-90 50 50)"
          strokeDasharray={c} strokeDashoffset={on ? c * (1 - pct) : c} style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="ring-in"><b className="mono" style={{ fontSize: size * 0.27 }}>{value}</b><span className="ms" style={{ fontSize: Math.max(10, size * 0.14) }}>/{max}</span></div>
    </div>
  );
}
