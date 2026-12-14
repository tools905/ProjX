import { describe, expect, it } from 'vitest';
import {
  authorshipLight, calibrationStats, integrityFlags, codeFingerprints, codeSections, codeSimilarityPct, csvField, extractDois, extractReferences,
  integritySummary, lmsCsv, nbaLevel, overlap, probeSentences, referenceTitle, titleSimilarity,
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
    // A short title inside a long unrelated one is not the same work (12 Dec 2026).
    expect(titleSimilarity('Information Dashboard Design', 'Integrating Information Governance as the Foundation for Information Dashboard Design Ontology')).toBeLessThan(0.8);
    expect(titleSimilarity('Deep learning', 'Deep learning')).toBe(1);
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

describe('integritySummary (always shown, 0% when clean)', () => {
  it('shows 0% for a clean project and keeps every check', () => {
    const s = integritySummary({ citations: { total: 0, verified: 0, items: [] }, web: { checked: 20, matches: [] }, code: { matches: [] }, checkedAt: '' }, 0);
    expect(s.map((x) => [x.key, x.pct, x.state])).toEqual([['copying', 0, 'clear'], ['web', 0, 'clear'], ['code', 0, 'clear'], ['references', null, 'clear']]);
  });
  it('flags copying over the threshold, web matches and code matches', () => {
    const s = integritySummary({ citations: { total: 4, verified: 3, items: [{ ref: 'x', status: 'not_found' }] }, web: { checked: 10, matches: [{ sentence: 's', url: 'u', title: 't', overlap: 0.9 }] }, code: { matches: [{ with: 'Team B', withSubmissionId: 'b', pct: 62 }] }, checkedAt: '' }, 41.26);
    expect(s.map((x) => [x.pct, x.state])).toEqual([[41.3, 'flag'], [10, 'flag'], [62, 'flag'], [75, 'flag']]);
  });
  it('says a check is off or still running rather than hiding it', () => {
    expect(integritySummary({ citations: null, web: { checked: 0, matches: [], note: 'Web check is off.' }, code: null, checkedAt: '' }, 0)[1]).toMatchObject({ state: 'off', pct: null });
    expect(integritySummary(null, null).every((x) => x.state === 'pending')).toBe(true);
  });
});

describe('probeSentences: long copied sentences (12 Dec 2026)', () => {
  it('searches a sentence over 40 words by its first 30 words instead of skipping it', () => {
    const long = 'Optical character recognition or optical character reader (OCR) is the electronic or mechanical conversion of images of typed, handwritten or printed text into machine-encoded text, whether from a scanned document, a photo of a document, a scene photo or from subtitle text superimposed on an image.';
    const got = probeSentences(long, 5);
    expect(got).toHaveLength(1);
    expect(got[0]!.split(' ')).toHaveLength(30);
    expect(got[0]!.startsWith('Optical character recognition')).toBe(true);
  });
});

describe('integrityFlags (F-EVAL-16)', () => {
  const lim = { similarityAmberPct: 20, similarityRedPct: 30, authorshipAmberPct: 80, authorshipRedPct: 65, citationFlagMin: 2 };
  const clean = { citations: { total: 2, verified: 2, items: [] }, web: { checked: 8, matches: [] }, code: { matches: [] }, checkedAt: '' };
  it('raises nothing for a clean project', () => {
    expect(integrityFlags(clean, [{ name: 'A', pct: 90 }], lim)).toEqual([]);
  });
  it('flags code, web, references and authorship over the limits', () => {
    const r = { ...clean, code: { matches: [{ with: 'Team B', withSubmissionId: 'x', pct: 100 }] }, web: { checked: 8, matches: [{ sentence: 's', url: 'https://en.wikipedia.org/x', title: 'Wikipedia', overlap: 0.83 }] },
      citations: { total: 3, verified: 1, items: [{ ref: 'a', status: 'not_found' as const }, { ref: 'b', status: 'not_found' as const }] } };
    expect(integrityFlags(r, [{ name: 'A', pct: 40 }, { name: 'B', pct: 90 }], lim).map((f) => f.code)).toEqual(['CODE_SIMILAR', 'WEB_MATCH', 'REFERENCES_NOT_FOUND', 'LOW_AUTHORSHIP']);
  });
  it('respects the limits', () => {
    const r = { ...clean, code: { matches: [{ with: 'B', withSubmissionId: 'x', pct: 25 }] }, citations: { total: 2, verified: 1, items: [{ ref: 'a', status: 'not_found' as const }] } };
    expect(integrityFlags(r, [{ name: 'A', pct: 70 }], lim)).toEqual([]);
  });
  it('does not flag web when the check was off', () => {
    expect(integrityFlags({ ...clean, web: { checked: 0, matches: [], note: 'off' } }, [], lim)).toEqual([]);
  });
});
