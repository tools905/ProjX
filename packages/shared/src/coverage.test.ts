import { describe, expect, it } from 'vitest';
import { coverageFlags, SHORTENED_REVIEW_BELOW, UNREADABLE_FILE_TEXT, UNREADABLE_REPO_TEXT } from './coverage';

const part = (source: string, text: string) => ({ source, text });

describe('coverageFlags (F-EVAL-13)', () => {
  it('no flags when everything was read and shown', () => {
    expect(coverageFlags({ parts: [part('Report: r.pdf', 'x'.repeat(500))], shownChars: 500, totalChars: 500, shortened: [] })).toEqual([]);
  });

  it('flags an unreadable file and an unreadable repository, naming each', () => {
    const f = coverageFlags({ parts: [part('Report: scan.pdf', UNREADABLE_FILE_TEXT), part('Code: org/app@abc1234', UNREADABLE_REPO_TEXT), part('Notes', 'fine')], shownChars: 100, totalChars: 100, shortened: [] });
    expect(f).toHaveLength(1);
    expect(f[0]!.code).toBe('UNREADABLE_FILE');
    expect(f[0]!.detail).toContain('Report: scan.pdf');
    expect(f[0]!.detail).toContain('Code: org/app@abc1234');
  });

  it('an empty file counts as unreadable', () => {
    expect(coverageFlags({ parts: [part('Report: empty.docx', '   ')], shownChars: 0, totalChars: 0, shortened: [] })[0]!.code).toBe('UNREADABLE_FILE');
  });

  it(`flags SHORTENED below ${SHORTENED_REVIEW_BELOW * 100}% shown, with the most-cut files first`, () => {
    const f = coverageFlags({ parts: [part('a', 'x')], shownChars: 50_000, totalChars: 200_000, shortened: [
      { source: 'README.md', total: 10_000, kept: 9_000 }, { source: 'Report: big.pdf', total: 120_000, kept: 20_000 }, { source: 'app.py', total: 40_000, kept: 10_000 },
    ] });
    expect(f.map((x) => x.code)).toEqual(['SHORTENED']);
    expect(f[0]!.detail).toMatch(/25%/);
    expect(f[0]!.detail.indexOf('big.pdf')).toBeLessThan(f[0]!.detail.indexOf('app.py'));
  });

  it('normal fair shortening of a long project is not a flag', () => {
    expect(coverageFlags({ parts: [part('a', 'x')], shownChars: 90_000, totalChars: 120_000, shortened: [{ source: 'big.pdf', total: 60_000, kept: 30_000 }] })).toEqual([]);
  });
});
