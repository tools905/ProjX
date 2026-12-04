import { describe, expect, it } from 'vitest';
import { deliverablesPutSchema, lateness, parseGithub } from './submission';

const due = new Date('2027-01-10T12:00:00Z');
const policy = { allowed: true, graceDays: 3, penaltyPctPerDay: 10 };

describe('lateness (BR-07)', () => {
  it('on time', () => expect(lateness(new Date('2027-01-10T11:59:00Z'), due, policy)).toMatchObject({ late: false, blocked: false }));
  it('a few hours late counts as one day', () => expect(lateness(new Date('2027-01-10T15:00:00Z'), due, policy)).toEqual({ late: true, lateDays: 1, penaltyPct: 10, blocked: false }));
  it('past the cutoff is blocked', () => expect(lateness(new Date('2027-01-14T12:00:01Z'), due, policy).blocked).toBe(true));
  it('no late work allowed', () => expect(lateness(new Date('2027-01-10T12:01:00Z'), due, { ...policy, allowed: false }).blocked).toBe(true));
});

describe('parseGithub', () => {
  it('accepts common forms', () => {
    expect(parseGithub('https://github.com/octocat/Hello-World')).toEqual({ owner: 'octocat', repo: 'Hello-World' });
    expect(parseGithub('github.com/octocat/Hello-World.git')).toEqual({ owner: 'octocat', repo: 'Hello-World' });
  });
  it('rejects other hosts and paths', () => {
    expect(parseGithub('https://gitlab.com/a/b')).toBeNull();
    expect(parseGithub('https://github.com/octocat')).toBeNull();
  });
});

describe('deliverables', () => {
  it('needs at least one item and valid file types', () => {
    expect(deliverablesPutSchema.safeParse({ items: [] }).success).toBe(false);
    expect(deliverablesPutSchema.safeParse({ items: [{ kind: 'file', label: 'Report', required: true, config: { types: [], maxMb: 10, maxFiles: 1 } }] }).success).toBe(false);
    expect(deliverablesPutSchema.safeParse({ items: [{ kind: 'text', label: 'Abstract', required: true, config: { long: true, maxWords: 300 } }] }).success).toBe(true);
  });
});
