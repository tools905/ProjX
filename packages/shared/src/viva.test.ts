import { describe, expect, it } from 'vitest';
import { DEFAULT_VIVA, VIVA_QUESTION_LEAK, istDay, overallPct, stripMarks, vivaSchema } from './assessment';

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
  it('F-VIVA-05: older viva settings still parse, and the new ones are checked', () => {
    expect(vivaSchema.safeParse({ lengthMin: 8, questions: 6, focus: ['design'], requireCamera: true }).success).toBe(true);
    expect(vivaSchema.safeParse({ ...DEFAULT_VIVA, focus: ['concepts', 'limitations'], difficulty: 'probing', followUps: 2, clarify: true, instructions: 'Keep it simple.' }).success).toBe(true);
    expect(vivaSchema.safeParse({ ...DEFAULT_VIVA, difficulty: 'impossible' }).success).toBe(false);
    expect(vivaSchema.safeParse({ ...DEFAULT_VIVA, followUps: 3 }).success).toBe(false);
    expect(vivaSchema.safeParse({ ...DEFAULT_VIVA, instructions: 'x'.repeat(1001) }).success).toBe(false);
    expect(DEFAULT_VIVA.clarify).toBe(true);
  });
  it('F-VIVA-05: takes marks out of evaluation text before a viva prompt sees it', () => {
    expect(stripMarks('Scored 3/5 because testing is not explained.')).toBe('Scored because testing is not explained.');
    expect(stripMarks('Gets 4 out of 10; 60% of the features work.')).toBe('Gets ; of the features work.');
    expect(stripMarks('Uses GPT-4 and 3 agents.')).toBe('Uses GPT-4 and 3 agents.');
  });
  it('F-VIVA-05: drops a viva question that would reveal the evaluation', () => {
    expect(VIVA_QUESTION_LEAK.test('Why did your testing section score low?')).toBe(true);
    expect(VIVA_QUESTION_LEAK.test('The evaluation found your design unclear; explain it.')).toBe(true);
    expect(VIVA_QUESTION_LEAK.test('You got 2/5 on design. Why?')).toBe(true);
    expect(VIVA_QUESTION_LEAK.test('How did you check that the invoice parser handles scanned PDFs?')).toBe(false);
  });
  it('F-VIVA-06: the dummy-viva day follows India time, and the next one opens at midnight IST', () => {
    expect(istDay(new Date('2026-12-09T18:29:00Z')).day).toBe('2026-12-09'); // 23:59 IST
    expect(istDay(new Date('2026-12-09T18:31:00Z')).day).toBe('2026-12-10'); // 00:01 IST next day
    expect(istDay(new Date('2026-12-09T04:00:00Z')).nextAt.toISOString()).toBe('2026-12-09T18:30:00.000Z');
    expect(istDay(new Date('2026-12-31T10:00:00Z')).nextAt.toISOString()).toBe('2026-12-31T18:30:00.000Z');
  });
});
