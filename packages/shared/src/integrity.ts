/**
 * Integrity checks (Phase 1, 6 Dec 2026): pure helpers for the citation check, the web check and code similarity.
 * The network calls (Crossref, OpenAlex, Tavily) live in the server; everything here is testable without them.
 */

export interface IntegrityReport {
  citations: { total: number; verified: number; items: { ref: string; status: 'verified' | 'not_found' | 'skipped'; doi?: string; title?: string; url?: string }[] } | null;
  web: { checked: number; matches: { sentence: string; url: string; title: string; overlap: number }[]; note?: string } | null;
  code: { matches: { with: string; withSubmissionId: string; pct: number }[] } | null;
  checkedAt: string;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

/** DOIs anywhere in the text (10.xxxx/...), lower-cased, trailing punctuation removed, unique. */
export function extractDois(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\b(10\.\d{4,9}\/[^\s"'<>]+)/gi)) out.add(m[1]!.replace(/[).,;\]]+$/, '').toLowerCase());
  return [...out];
}

/**
 * The reference list: lines after a "References" / "Bibliography" / "Works cited" heading, else any line that looks like a
 * citation (has a DOI, or "Author, A. (2021)" / "et al." with a year). At most `max` entries.
 */
export function extractReferences(text: string, max = 15): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const head = lines.findIndex((l) => /^(\d+[.)]?\s*)?(references|bibliography|works cited|sources|citations)\s*:?$/i.test(l));
  const looksLikeRef = (l: string) => l.length >= 25 && l.length <= 400 && (/\b10\.\d{4,9}\//.test(l) || (/\b(19|20)\d{2}\b/.test(l) && (/et al\.?/i.test(l) || /^[A-Z][A-Za-z'’-]+,\s+[A-Z]/.test(l.replace(/^(\[\d+\]|\d+[.)])\s*/, '')))));
  // Under a heading: every line until the next section (appendix, acknowledgements); else only citation-looking lines.
  const pool = head >= 0 ? lines.slice(head + 1) : lines.filter(looksLikeRef);
  const refs: string[] = [];
  for (const l of pool) {
    if (head >= 0 && /^(appendix|acknowledg|annex)/i.test(l)) break;
    if (l.length < 20) continue;
    const clean = l.replace(/^(\[\d+\]|\d+[.)]|[-•*])\s*/, '').trim();
    if (clean.length >= 20 && !refs.includes(clean)) refs.push(clean);
    if (refs.length >= max) break;
  }
  return refs;
}

/** The title part of a reference: the quoted part, else the longest sentence-like chunk after the year. */
export function referenceTitle(ref: string): string {
  const q = ref.match(/[“"]([^”"]{10,250})[”"]/);
  if (q) return q[1]!.trim();
  const afterYear = ref.split(/\(\s*(?:19|20)\d{2}[a-z]?\s*\)\.?|\b(?:19|20)\d{2}[a-z]?\.\s/)[1] ?? ref;
  const parts = afterYear.split(/\.\s+/).map((x) => x.trim()).filter((x) => x.length >= 10);
  return (parts[0] ?? afterYear).replace(/\s+/g, ' ').slice(0, 250);
}

/**
 * Word-overlap similarity of two titles (0..1): shared words / words of the shorter one, but only when the shared words
 * are also at least half of the longer one. Otherwise a short title inside a long unrelated one ("Information Dashboard
 * Design" in "Integrating Information Governance as the Foundation for Information Dashboard Design Ontology") counted
 * as the same work (12 Dec 2026).
 */
export function titleSimilarity(a: string, b: string): number {
  const A = new Set(words(a).filter((w) => w.length > 2)), B = new Set(words(b).filter((w) => w.length > 2));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  const ofLonger = n / Math.max(A.size, B.size);
  return ofLonger >= 0.5 ? n / Math.min(A.size, B.size) : ofLonger;
}

/**
 * Sentences worth searching the web for: plain prose, 14-40 words, not code, not a heading or a reference, most
 * distinctive first (more long words). At most `n`.
 */
export function probeSentences(text: string, n = 5): string[] {
  // Split at every sentence end (a sentence followed by code must not merge with the code).
  // Long sentences (often the copied ones, e.g. a Wikipedia lead) are searched by their first 30 words, not skipped (12 Dec 2026).
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!?;])\s+/).map((s) => { const w = s.trim().split(' '); return w.length > 40 ? w.slice(0, 30).join(' ') : s; });
  const ok = sentences.map((s) => s.trim()).filter((s) => {
    const w = s.split(' ');
    return w.length >= 14 && w.length <= 40 && !/[{};=<>]|\bfunction\b|\bimport\b|\bdef\b|https?:\/\//.test(s) && !/\b10\.\d{4,9}\//.test(s) && /^[A-Z]/.test(s);
  });
  const score = (s: string) => s.split(' ').filter((w) => w.length >= 7).length;
  return [...new Set(ok)].sort((a, b) => score(b) - score(a)).slice(0, n);
}

/** How much of `sentence` appears in `snippet`: shared word 3-grams / 3-grams of the sentence (0..1). */
export function overlap(sentence: string, snippet: string): number {
  const grams = (t: string[]) => { const g = new Set<string>(); for (let i = 0; i + 2 < t.length; i++) g.add(`${t[i]} ${t[i + 1]} ${t[i + 2]}`); return g; };
  const A = grams(words(sentence)), B = grams(words(snippet));
  if (!A.size) return 0;
  let n = 0; for (const g of A) if (B.has(g)) n++;
  return Math.round((n / A.size) * 100) / 100;
}

const CODE_EXT = /\.(py|js|jsx|ts|tsx|java|c|cc|cpp|h|cs|go|rb|php|kt|swift|rs|scala|sql|ipynb|m|r)$/i;
/** Code files in an extracted text: "=== path ===" / "--- path" sections whose path is a code file. */
export function codeSections(text: string): { path: string; code: string }[] {
  const out: { path: string; code: string }[] = [];
  const re = /^(?:={3,}|-{3,}|#{2,})\s*([^\n=]+?)\s*(?:={3,})?\s*$/gm;
  const marks = [...text.matchAll(re)].map((m) => ({ path: m[1]!.trim(), at: m.index!, end: m.index! + m[0].length }));
  marks.forEach((m, i) => { if (CODE_EXT.test(m.path)) out.push({ path: m.path, code: text.slice(m.end, marks[i + 1]?.at ?? text.length) }); });
  return out;
}

/**
 * Code fingerprints that survive renaming and reformatting: comments and strings dropped, identifiers → "v",
 * numbers → "0", then hashes of every k-token window, thinned by winnowing (window w). Returns the selected hashes.
 */
export function codeFingerprints(code: string, k = 5, w = 4): Set<number> {
  const KEYWORDS = new Set(['if', 'else', 'for', 'while', 'return', 'def', 'class', 'function', 'const', 'let', 'var', 'import', 'from', 'try', 'except', 'catch', 'new', 'in', 'and', 'or', 'not', 'async', 'await', 'public', 'private', 'static', 'void', 'int', 'self', 'this', 'with', 'as', 'lambda', 'yield', 'switch', 'case', 'break', 'continue']);
  const stripped = code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/#.*$/gm, ' ').replace(/(["'`])(?:\\.|(?!\1).)*\1/g, ' s ');
  const tokens = (stripped.match(/[A-Za-z_]\w*|\d+(?:\.\d+)?|[^\s\w]/g) ?? []).map((t) => (/^\d/.test(t) ? '0' : /^[A-Za-z_]/.test(t) ? (KEYWORDS.has(t) ? t : 'v') : t));
  const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const hs: number[] = [];
  for (let i = 0; i + k <= tokens.length; i++) hs.push(hash(tokens.slice(i, i + k).join(' ')));
  const out = new Set<number>();
  if (hs.length <= w) { hs.forEach((h) => out.add(h)); return out; }
  for (let i = 0; i + w <= hs.length; i++) out.add(Math.min(...hs.slice(i, i + w)));
  return out;
}

/** Share of the smaller fingerprint set found in the other, as a whole percent (0..100). Tiny code (<8 prints) is 0. */
export function codeSimilarityPct(a: Set<number>, b: Set<number>): number {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  if (small.size < 8) return 0;
  let n = 0; for (const h of small) if (big.has(h)) n++;
  return Math.round((100 * n) / small.size);
}

/** Authorship confidence light from the viva (BR-13 defaults: green ≥ 80, amber 65-79, red < 65). */
export function authorshipLight(pct: number | null | undefined, green = 80, amber = 65): 'green' | 'amber' | 'red' | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  return pct >= green ? 'green' : pct >= amber ? 'amber' : 'red';
}

/** Faculty calibration: how close the AI's viva marks are to the faculty's own (both out of 10). */
export function calibrationStats(pairs: { ai: number; faculty: number }[]) {
  if (!pairs.length) return { n: 0, meanAbsDiff: null as number | null, within1Pct: null as number | null, bias: null as number | null, verdict: 'Mark at least 3 vivas to see how close the AI is.' };
  const diffs = pairs.map((p) => p.ai - p.faculty);
  const mad = diffs.reduce((s, d) => s + Math.abs(d), 0) / diffs.length;
  const within1 = (100 * diffs.filter((d) => Math.abs(d) <= 1).length) / diffs.length;
  const bias = diffs.reduce((s, d) => s + d, 0) / diffs.length;
  const r = (x: number) => Math.round(x * 10) / 10;
  const verdict = pairs.length < 3 ? 'Mark at least 3 vivas to see how close the AI is.'
    : mad <= 1 ? 'The AI marks very close to you.' : mad <= 2 ? 'The AI is roughly in line with you; check the vivas where you differ.' : 'The AI differs from you a lot. Review its marks before publishing.';
  return { n: pairs.length, meanAbsDiff: r(mad), within1Pct: Math.round(within1), bias: r(bias), verdict };
}

/** NBA attainment level from the share of students who reached the target: ≥70% → 3, ≥60% → 2, ≥50% → 1, else 0. */
export function nbaLevel(pctStudentsAtTarget: number, cuts: [number, number, number] = [50, 60, 70]): 0 | 1 | 2 | 3 {
  return pctStudentsAtTarget >= cuts[2] ? 3 : pctStudentsAtTarget >= cuts[1] ? 2 : pctStudentsAtTarget >= cuts[0] ? 1 : 0;
}

/** One CSV field, quoted when needed (RFC 4180). */
export function csvField(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** LMS grade import (Moodle / Canvas style): Email, ID number, Name, then the grade column and a feedback column. */
export function lmsCsv(title: string, rows: { email: string; idNumber: string | null; name: string; grade: number | null; feedback?: string }[]): string {
  const head = ['Email address', 'ID number', 'Full name', title, `${title} feedback`];
  return [head, ...rows.map((r) => [r.email, r.idNumber ?? '', r.name, r.grade == null ? '' : r.grade, r.feedback ?? ''])].map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n';
}

/**
 * One line per integrity check, always present, so a clean project shows "0%" instead of nothing (9 Dec 2026).
 * `copyingPct` is the evaluation's similarity with other projects in the batch (null = not compared yet).
 * Each check: pct (0-100, null when it didn't run), state, and a plain-English line.
 */
export type IntegrityCheck = { key: 'copying' | 'web' | 'code' | 'references'; label: string; pct: number | null; state: 'clear' | 'flag' | 'pending' | 'off'; text: string };
export function integritySummary(report: IntegrityReport | null, copyingPct: number | null, threshold = 30, citationFlagMin = 1): IntegrityCheck[] {
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const copy: IntegrityCheck = copyingPct == null
    ? { key: 'copying', label: 'Copied from other projects', pct: null, state: 'pending', text: 'Compared once every project in the batch is marked.' }
    : { key: 'copying', label: 'Copied from other projects', pct: r1(copyingPct), state: copyingPct >= threshold ? 'flag' : 'clear', text: `${r1(copyingPct)}% of the text matches another project in this batch.` };
  if (!report) {
    const pending = (key: IntegrityCheck['key'], label: string): IntegrityCheck => ({ key, label, pct: null, state: 'pending', text: 'Running after marking.' });
    return [copy, pending('web', 'Plagiarism (web sources)'), pending('code', 'Code like another project'), pending('references', 'References verified')];
  }
  const w = report.web, k = report.code, c = report.citations;
  const web: IntegrityCheck = !w || w.note
    ? { key: 'web', label: 'Plagiarism (web sources)', pct: null, state: 'off', text: w?.note ?? 'Not checked.' }
    : (() => { const pct = w.checked ? r1((100 * w.matches.length) / w.checked) : 0;
      return { key: 'web' as const, label: 'Plagiarism (web sources)', pct, state: w.matches.length ? 'flag' as const : 'clear' as const, text: `${w.matches.length} of ${w.checked} sentences checked match a web page.` }; })();
  const top = k?.matches[0];
  const code: IntegrityCheck = !k
    ? { key: 'code', label: 'Code like another project', pct: null, state: 'off', text: 'Not checked.' }
    : { key: 'code', label: 'Code like another project', pct: top ? top.pct : 0, state: top ? 'flag' : 'clear', text: top ? `${top.pct}% like another project's code.` : 'No code matches another project.' };
  const refs: IntegrityCheck = !c
    ? { key: 'references', label: 'References verified', pct: null, state: 'off', text: 'Not checked.' }
    : c.total
      ? { key: 'references', label: 'References verified', pct: r1((100 * c.verified) / c.total), state: c.items.filter((i) => i.status === 'not_found').length >= citationFlagMin ? 'flag' : 'clear', text: `${c.verified} of ${c.total} references found on Crossref or OpenAlex.` }
      : { key: 'references', label: 'References verified', pct: null, state: 'clear', text: 'No reference list in the work.' };
  return [copy, web, code, refs];
}

/** Thresholds from the programme policy (Settings → Integrity). */
export interface IntegrityLimits { similarityAmberPct: number; similarityRedPct: number; authorshipAmberPct: number; authorshipRedPct: number; citationFlagMin: number }
export const INTEGRITY_FLAG_CODES = ['CODE_SIMILAR', 'WEB_MATCH', 'REFERENCES_NOT_FOUND', 'LOW_AUTHORSHIP'] as const;

/**
 * F-EVAL-16: which integrity results need a faculty look ("Check"). Never changes a mark.
 * - code at or above the red similarity limit to another project in the batch
 * - any long sentence found word-for-word on a web page
 * - at least citationFlagMin references not found on Crossref/OpenAlex
 * - viva authorship confidence below the red limit (any member)
 */
export function integrityFlags(report: IntegrityReport | null, authorship: { name: string; pct: number }[], lim: IntegrityLimits): { code: (typeof INTEGRITY_FLAG_CODES)[number]; detail: string }[] {
  const out: ReturnType<typeof integrityFlags> = [];
  const top = report?.code?.matches[0];
  if (top && top.pct >= lim.similarityRedPct) out.push({ code: 'CODE_SIMILAR', detail: `${top.pct}% of the code is like ${top.with}'s (limit ${lim.similarityRedPct}%).` });
  const w = report?.web;
  if (w && !w.note && w.matches.length) out.push({ code: 'WEB_MATCH', detail: `${w.matches.length} of ${w.checked} sentences checked match a web page, e.g. ${w.matches[0]!.title || w.matches[0]!.url}.` });
  const missing = report?.citations?.items.filter((i) => i.status === 'not_found').length ?? 0;
  if (missing >= lim.citationFlagMin) out.push({ code: 'REFERENCES_NOT_FOUND', detail: `${missing} reference${missing === 1 ? '' : 's'} could not be found on Crossref or OpenAlex.` });
  const low = authorship.filter((a) => a.pct < lim.authorshipRedPct);
  if (low.length) out.push({ code: 'LOW_AUTHORSHIP', detail: `Viva authorship confidence below ${lim.authorshipRedPct}%: ${low.map((a) => `${a.name} ${a.pct}%`).join(', ')}.` });
  return out;
}
