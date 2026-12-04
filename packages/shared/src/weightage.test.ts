import { describe, expect, it } from 'vitest';
import { autoOutcomes, coPutSchema, marksFor, rubricPutSchema } from './index';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const crit = (weightPct: number) => ({ name: 'Criterion', weightPct, courseOutcomeId: null });

describe('weightage-based rubric (4 Dec 2026)', () => {
  it('accepts weightages that add up to 100', () => {
    expect(rubricPutSchema.safeParse({ totalMarks: 25, criteria: [crit(25), crit(20), crit(25), crit(15), crit(15)] }).success).toBe(true);
    expect(rubricPutSchema.safeParse({ totalMarks: 100, criteria: [crit(33.33), crit(33.33), crit(33.34)] }).success).toBe(true);
  });
  it('refuses weightages that do not add up to 100, and totals outside 1-100', () => {
    expect(rubricPutSchema.safeParse({ totalMarks: 25, criteria: [crit(50), crit(40)] }).success).toBe(false);
    expect(rubricPutSchema.safeParse({ totalMarks: 0, criteria: [crit(100)] }).success).toBe(false);
    expect(rubricPutSchema.safeParse({ totalMarks: 150, criteria: [crit(100)] }).success).toBe(false);
  });
  it('turns a weightage into marks', () => {
    expect(marksFor(25, 25)).toBe(6.25);
    expect(marksFor(25, 15)).toBe(3.75);
    expect(marksFor(100, 33.33)).toBe(33.33);
  });
});

describe('CO-PO weightages', () => {
  const co = (links: Record<string, number>) => ({ cos: [{ code: 'CO1', statement: 'Design a working system', links }] });
  it('accepts a CO whose PO weightages add up to 100, or one not mapped yet', () => {
    expect(coPutSchema.safeParse(co({ [id(1)]: 60, [id(2)]: 40 })).success).toBe(true);
    expect(coPutSchema.safeParse(co({})).success).toBe(true);
  });
  it('refuses weightages that do not add up to 100', () => {
    const r = coPutSchema.safeParse(co({ [id(1)]: 50, [id(2)]: 40 }));
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/90%/);
  });
});

describe('automatic CO mapping', () => {
  const cos = [
    { id: 'co1', code: 'CO1', statement: 'Identify a real problem and who it affects' },
    { id: 'co2', code: 'CO2', statement: 'Compare design options and justify the chosen design' },
    { id: 'co3', code: 'CO3', statement: 'Build and test a working system that matches the design' },
  ];
  const c = (name: string, courseOutcomeId: string | null = null) => ({ name, courseOutcomeId });
  it('maps each criterion to the CO with the closest wording, and keeps chosen ones', () => {
    const r = autoOutcomes([c('Clarity of Problem Statement'), c('Design options compared'), c('Working system built', 'co1')], cos);
    expect(r.map((x) => x.courseOutcomeId)).toEqual(['co1', 'co2', 'co1']);
  });
  it('spreads criteria with no matching words over the least used COs', () => {
    const r = autoOutcomes([c('Alpha'), c('Beta'), c('Gamma')], cos);
    expect(new Set(r.map((x) => x.courseOutcomeId)).size).toBe(3);
  });
  it('leaves criteria alone when the course has no COs', () => {
    expect(autoOutcomes([c('Alpha')], [])[0]!.courseOutcomeId).toBeNull();
  });
});
