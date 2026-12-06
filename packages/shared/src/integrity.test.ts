import { describe, expect, it } from 'vitest';
import {
  authorshipLight, calibrationStats, codeFingerprints, codeSections, codeSimilarityPct, csvField, extractDois, extractReferences,
  lmsCsv, nbaLevel, overlap, probeSentences, referenceTitle, titleSimilarity,
} from './integrity';

describe('citations', () => {
  const paper = `Our system extracts invoice fields.

References
[1] Smith, J. (2021). "Layout-aware document understanding for invoices." Journal of AI, 4(2). https://doi.org/10.1234/jai.2021.042.
[2] Lee, K. et al. (2020). Few-shot extraction with large language models. In Proc. ACL.
3. Brown, T. (2019). Short.
Appendix A
Not a reference line at all, but long enough to be picked up by mistake.`;

  it('finds DOIs and strips trailing punctuation', () => {
    expect(extractDois(paper)).toEqual(['10.1234/jai.2021.042']);
  });
  it('reads the list under the References heading and stops at the appendix', () => {
    const refs = extractReferences(paper);
    expect(refs).toHaveLength(3);
    expect(refs[0]).toMatch(/^Smith, J\./);
    expect(refs.some((r) => /Not a reference/.test(r))).toBe(false);
  });
  it('falls back to citation-looking lines when there is no heading', () => {
    expect(extractReferences('Intro text.\nVaswani, A. et al. (2017). Attention is all you need. NeurIPS.\nOther text')).toHaveLength(1);
  });
  it('takes the quoted title, else the part after the year', () => {
    expect(referenceTitle('Smith, J. (2021). "Layout-aware document understanding for invoices." Journal of AI.')).toBe('Layout-aware document understanding for invoices.');
    expect(referenceTitle('Lee, K. et al. (2020). Few-shot extraction with large language models. In Proc. ACL.')).toBe('Few-shot extraction with large language models');
  });
  it('compares titles by shared words', () => {
    expect(titleSimilarity('Attention is all you need', 'Attention Is All You Need')).toBe(1);
    expect(titleSimilarity('Attention is all you need', 'Deep residual learning')).toBe(0);
  });
});

describe('web check', () => {
  it('picks long prose sentences, not code or links', () => {
    const t = 'Short one. The finance office processes about three hundred supplier invoices every month and staff spend roughly twenty hours typing them into the accounting system by hand. const x = { a: 1 }; function f() { return 1; } and many more tokens here to make it long enough for the filter to see. See https://example.com for the long link sentence that should not be used as a probe.';
    const p = probeSentences(t);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/^The finance office/);
  });
  it('measures how much of a sentence a snippet contains', () => {
    const s = 'The finance office processes about three hundred supplier invoices every month';
    expect(overlap(s, `Report: ${s} by hand.`)).toBe(1);
    expect(overlap(s, 'Completely unrelated text about weather forecasts.')).toBe(0);
  });
});

describe('code similarity', () => {
  const a = `def total(items):\n    # sum the line items\n    s = 0\n    for it in items:\n        s += it.price * it.qty\n    return s\n\ndef tax(x):\n    return x * 0.18\n`;
  const renamed = `def grand_sum(rows):\n    acc = 0\n    for r in rows:\n        acc += r.cost * r.count  # renamed\n    return acc\n\ndef gst(v):\n    return v * 0.18\n`;
  const other = `class Server:\n    def __init__(self, port):\n        self.port = port\n    def start(self):\n        print("listening", self.port)\n        while True:\n            pass\n`;
  it('sees through renamed variables and comments', () => {
    expect(codeSimilarityPct(codeFingerprints(a), codeFingerprints(renamed))).toBeGreaterThanOrEqual(80);
  });
  it('keeps different code apart', () => {
    expect(codeSimilarityPct(codeFingerprints(a), codeFingerprints(other))).toBeLessThan(40);
  });
  it('ignores tiny snippets', () => {
    expect(codeSimilarityPct(codeFingerprints('x = 1'), codeFingerprints('x = 1'))).toBe(0);
  });
  it('splits extracted text into code files', () => {
    const s = codeSections('=== README.md ===\nhello\n=== src/app.py ===\nprint(1)\n=== notes.txt ===\nx');
    expect(s.map((x) => x.path)).toEqual(['src/app.py']);
    expect(s[0]!.code.trim()).toBe('print(1)');
  });
});

describe('authorship and calibration', () => {
  it('maps confidence to the BR-13 lights', () => {
    expect(authorshipLight(85)).toBe('green');
    expect(authorshipLight(70)).toBe('amber');
    expect(authorshipLight(40)).toBe('red');
    expect(authorshipLight(null)).toBeNull();
  });
  it('summarises how close the AI is to the faculty', () => {
    const s = calibrationStats([{ ai: 8, faculty: 7 }, { ai: 6, faculty: 6 }, { ai: 9, faculty: 5 }]);
    expect(s.n).toBe(3);
    expect(s.meanAbsDiff).toBe(1.7);
    expect(s.within1Pct).toBe(67);
    expect(s.bias).toBe(1.7);
    expect(calibrationStats([]).meanAbsDiff).toBeNull();
  });
});

describe('reports', () => {
  it('turns the share of students at target into an NBA level', () => {
    expect([75, 65, 55, 40].map((x) => nbaLevel(x))).toEqual([3, 2, 1, 0]);
  });
  it('writes an LMS import CSV with quoting', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    const csv = lmsCsv('Invoice project', [{ email: 'a@x.in', idNumber: 'GA1', name: 'Asha, K', grade: 72.5 }, { email: 'b@x.in', idNumber: null, name: 'Ben', grade: null }]);
    expect(csv.split('\r\n')[0]).toBe('Email address,ID number,Full name,Invoice project,Invoice project feedback');
    expect(csv.split('\r\n')[1]).toBe('a@x.in,GA1,"Asha, K",72.5,');
    expect(csv.split('\r\n')[2]).toBe('b@x.in,,Ben,,');
  });
});
