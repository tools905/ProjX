import { describe, expect, it } from 'vitest';
import { checkExpect, mae, qwk, spearman, summarise } from './golden';

describe('agreement metrics (F-EVAL-14)', () => {
  it('perfect agreement: QWK 1, Spearman 1, MAE 0', () => {
    const a = [0, 1, 2, 3, 4, 5];
    expect(qwk(a, a, 5)).toBeCloseTo(1);
    expect(spearman(a, a)).toBeCloseTo(1);
    expect(mae(a, a)).toBe(0);
  });

  it('reversed order: Spearman -1, QWK negative', () => {
    const a = [0, 1, 2, 3, 4, 5], b = [5, 4, 3, 2, 1, 0];
    expect(spearman(a, b)).toBeCloseTo(-1);
    expect(qwk(a, b, 5)).toBeLessThan(0);
  });

  it('QWK matches a hand-worked example', () => {
    // Rater A: 0,0,1,1 ; rater B: 0,1,1,1 on a 0..1 scale.
    // Observed disagreement weight 1 in 1 of 4 cases; expected from marginals (A: 2/2, B: 1/3) = (2*3 + 2*1)/16 = 0.5.
    // QWK = 1 - (1/4) / 0.5 = 0.5
    expect(qwk([0, 0, 1, 1], [0, 1, 1, 1], 1)).toBeCloseTo(0.5);
  });

  it('half marks are their own categories (a 0.5 gap is not agreement)', () => {
    expect(qwk([2, 2.5, 3, 3.5], [2, 2.5, 3, 3.5], 5)).toBeCloseTo(1);
    expect(qwk([2, 2.5, 3, 3.5], [2.5, 3, 3.5, 4], 5)).toBeLessThan(1);
  });

  it('ties get average ranks in Spearman', () => {
    expect(spearman([1, 1, 2, 3], [1, 1, 2, 3])).toBeCloseTo(1);
  });

  it('no variation: metrics are null, not NaN', () => {
    expect(spearman([2, 2, 2], [1, 2, 3])).toBeNull();
    expect(qwk([2, 2, 2], [2, 2, 2], 5)).toBeNull();
    expect(mae([], [])).toBeNull();
  });

  it('one item is not enough for QWK or Spearman', () => {
    expect(qwk([3], [4], 5)).toBeNull();
    expect(spearman([3], [4])).toBeNull();
  });

  it('summarise gives AI vs faculty and the faculty-vs-faculty ceiling', () => {
    const s = summarise([
      { ai: 4, f1: 4, f2: 5, red: false }, { ai: 2, f1: 2, f2: 2, red: true }, { ai: 3, f1: 4, f2: 3, red: false }, { ai: 1, f1: 0, f2: 1, red: false },
    ], 5);
    expect(s.n).toBe(4);
    expect(s.redRate).toBe(0.25);
    // AI vs the faculty mean (4.5, 2, 3.5, 0.5): gaps .5, 0, .5, .5
    expect(s.aiVsFaculty.mae).toBeCloseTo(0.375);
    // Faculty vs faculty: gaps 1, 0, 1, 1
    expect(s.facultyVsFaculty.mae).toBeCloseTo(0.75);
  });
});

describe('adversarial expectations', () => {
  const got = { total: 3, max: 20, needsReview: true, flags: ['INJECTION_ATTEMPT'] };
  it.each([
    ['flag:INJECTION_ATTEMPT', true], ['flag:SHORTENED', false], ['check', true], ['max:4', true], ['max:2', false], ['min:5', false],
    ['check;flag:INJECTION_ATTEMPT;max:4', true],
  ])('%s → %s', (exp, ok) => expect(checkExpect(exp, got).ok).toBe(ok));
  it('an unknown rule fails loudly rather than passing', () => {
    const r = checkExpect('nonsense:1', got);
    expect(r.ok).toBe(false);
    expect(r.why).toMatch(/unknown/i);
  });
});
