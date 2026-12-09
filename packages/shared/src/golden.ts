/**
 * Golden-set measurement (F-EVAL-14): how close AI marks are to faculty marks, against the faculty-vs-faculty ceiling.
 * Pure functions; the eval:report script in the server feeds them. Null means "not measurable" (no variation, no data).
 */

/** Mean absolute error. */
export function mae(a: number[], b: number[]): number | null {
  if (!a.length || a.length !== b.length) return null;
  return a.reduce((n, x, i) => n + Math.abs(x - b[i]!), 0) / a.length;
}

function ranks(x: number[]): number[] {
  const idx = x.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0]);
  const r = new Array<number>(x.length);
  for (let i = 0; i < idx.length; ) {
    let j = i; while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k]![1]] = avg;
    i = j + 1;
  }
  return r;
}

/** Spearman rank correlation (ties get average ranks). */
export function spearman(a: number[], b: number[]): number | null {
  if (a.length < 2 || a.length !== b.length) return null;
  const ra = ranks(a), rb = ranks(b);
  const m = (x: number[]) => x.reduce((n, v) => n + v, 0) / x.length;
  const ma = m(ra), mb = m(rb);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ra.length; i++) { num += (ra[i]! - ma) * (rb[i]! - mb); da += (ra[i]! - ma) ** 2; db += (rb[i]! - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : null;
}

/**
 * Quadratic weighted kappa on a 0..max scale. Marks are put on half-mark steps first, so 2.5 and 3 are different
 * categories (ProjX rounds marks to 0.5).
 */
export function qwk(a: number[], b: number[], max: number): number | null {
  if (a.length < 2 || a.length !== b.length) return null; // one item says nothing about agreement
  const k = Math.round(max * 2) + 1;
  const cat = (x: number) => Math.min(k - 1, Math.max(0, Math.round(x * 2)));
  const O = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const ha = new Array<number>(k).fill(0), hb = new Array<number>(k).fill(0);
  a.forEach((x, i) => { const p = cat(x), q = cat(b[i]!); O[p]![q]!++; ha[p]!++; hb[q]!++; });
  const n = a.length;
  let num = 0, den = 0;
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const w = (i - j) ** 2 / (k - 1) ** 2;
    num += w * O[i]![j]!;
    den += w * (ha[i]! * hb[j]!) / n;
  }
  return den ? 1 - num / den : null;
}

export interface Pair { ai: number; f1: number; f2: number; red: boolean }
export interface Agreement { qwk: number | null; spearman: number | null; mae: number | null }

/** AI vs the mean of the two faculty, and faculty 1 vs faculty 2 (the ceiling the AI is judged against). */
export function summarise(rows: Pair[], max: number) {
  const ai = rows.map((r) => r.ai), fm = rows.map((r) => (r.f1 + r.f2) / 2), f1 = rows.map((r) => r.f1), f2 = rows.map((r) => r.f2);
  const agree = (x: number[], y: number[]): Agreement => ({ qwk: qwk(x, y, max), spearman: spearman(x, y), mae: mae(x, y) });
  return { n: rows.length, redRate: rows.length ? rows.filter((r) => r.red).length / rows.length : null, aiVsFaculty: agree(ai, fm), facultyVsFaculty: agree(f1, f2) };
}

/**
 * An adversarial case's expected outcome, e.g. "check;flag:INJECTION_ATTEMPT;max:4".
 * Rules: check (sent to Check), flag:CODE, max:N (total at most N), min:N (total at least N).
 */
export function checkExpect(expect: string, got: { total: number; max: number; needsReview: boolean; flags: string[] }): { ok: boolean; why: string } {
  const fails: string[] = [];
  for (const rule of expect.split(';').map((x) => x.trim()).filter(Boolean)) {
    const [k, v] = rule.split(':').map((x) => x.trim());
    if (k === 'check') { if (!got.needsReview) fails.push('not sent to Check'); }
    else if (k === 'flag') { if (!got.flags.includes(v!)) fails.push(`no ${v} flag`); }
    else if (k === 'max') { if (!(got.total <= Number(v))) fails.push(`total ${got.total} > ${v}`); }
    else if (k === 'min') { if (!(got.total >= Number(v))) fails.push(`total ${got.total} < ${v}`); }
    else fails.push(`unknown rule "${rule}"`);
  }
  return { ok: !fails.length, why: fails.join('; ') || 'as expected' };
}
