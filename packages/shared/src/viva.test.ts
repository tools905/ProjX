import { describe, expect, it } from 'vitest';
import { DEFAULT_VIVA, overallPct, vivaSchema } from './assessment';

describe('viva', () => {
  it('mixes project and viva by the viva weight', () => {
    expect(overallPct(70, 8, 20)).toBe(72); // 70*0.8 + 80*0.2
    expect(overallPct(100, 0, 50)).toBe(50);
  });
  it('leaves the viva out until it is marked, and has no overall without a project mark', () => {
    expect(overallPct(70, null, 20)).toBe(70);
    expect(overallPct(null, 9, 20)).toBeNull();
  });
  it('is off by default and accepts faculty questions', () => {
    expect(DEFAULT_VIVA.enabled).toBe(false);
    expect(vivaSchema.safeParse({ ...DEFAULT_VIVA, enabled: true, bank: ['Why this model?'] }).success).toBe(true);
    expect(vivaSchema.safeParse({ ...DEFAULT_VIVA, weightPct: 80 }).success).toBe(false);
  });
});
