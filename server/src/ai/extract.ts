import JSZip from 'jszip';
import mammoth from 'mammoth';
import pdf from 'pdf-parse';
import * as XLSX from 'xlsx';
import { env } from '../env';
import { repoZip } from './github-public';

const CODE = /\.(py|js|ts|tsx|jsx|java|c|cpp|h|cs|go|rb|kt|swift|sql|md|txt|json|html|css|ipynb|yaml|yml)$/i;
const MAX_FILE_CHARS = 40_000;
const xmlText = (x: string) => x.replace(/<a:p>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').trim();
/** Shortened text always says so (F-EVAL-13): the AI must not read a cut file as the whole file, and the cuts are counted. */
export const TRUNCATED = '[…truncated]';
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n${TRUNCATED}` : s);
const clip = (s: string) => cut(s, MAX_FILE_CHARS);
/** A line saying how many files were left out, so it is never silent. */
export const notRead = (n: number, what: string) => `[${n} more ${what} not read]`;

/**
 * pdf-parse's first call in a fresh process fails on every PDF ("bad XRef entry" / "Invalid PDF structure"), and
 * pdf.js takes over the buffer it is given (6 Dec 2026). Render restarts often, so the first brief or report after each
 * start came back unreadable. Each attempt gets its own copy, and one retry covers the first call.
 */
export async function pdfText(buf: Buffer): Promise<string> {
  let last: unknown;
  for (let i = 0; i < 2; i++) {
    try { return (await pdf(Buffer.from(buf))).text; } catch (e) { last = e; }
  }
  throw last;
}

/** Plain text from one uploaded file. Unknown or binary formats give ''. */
export async function fileText(name: string, buf: Buffer): Promise<string> {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  try {
    if (ext === 'pdf') return clip(await pdfText(buf));
    if (ext === 'docx') return clip((await mammoth.extractRawText({ buffer: buf })).value);
    if (ext === 'pptx') {
      const zip = await JSZip.loadAsync(buf);
      const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
      const out: string[] = [];
      for (const [i, f] of slides.entries()) out.push(`Slide ${i + 1}: ${xmlText(await zip.file(f)!.async('string'))}`);
      return clip(out.join('\n'));
    }
    if (ext === 'xlsx') {
      const wb = XLSX.read(buf, { type: 'buffer' });
      // Empty rows (blank evaluation sheets) are dropped so they don't crowd out the content.
      return clip(wb.SheetNames.map((n) => `Sheet ${n}\n${XLSX.utils.sheet_to_csv(wb.Sheets[n]!).split('\n').filter((l) => /[^,\s]/.test(l)).join('\n')}`).join('\n'));
    }
    if (ext === 'zip') {
      const zip = await JSZip.loadAsync(buf);
      const out: string[] = [];
      let total = 0, skipped = 0;
      for (const f of Object.values(zip.files)) {
        if (f.dir || /node_modules|\.git\/|__MACOSX|\/\._/.test(f.name)) continue;
        // Documents inside a zip (a report PDF, a slide deck) are read like uploads; code files as text.
        const doc = /\.(pdf|docx|pptx|xlsx)$/i.test(f.name);
        if (!doc && !CODE.test(f.name)) continue;
        if (total > MAX_FILE_CHARS * 2) { skipped++; continue; }
        const raw = doc ? await fileText(f.name, Buffer.from(await f.async('uint8array'))) : await f.async('string');
        const t = /\.json$/i.test(f.name) ? n8nOutline(raw) ?? raw : raw;
        if (!t.trim()) continue;
        total += t.length;
        out.push(`--- ${f.name}\n${cut(t, doc ? 20_000 : 8000)}`);
      }
      if (skipped) out.push(notRead(skipped, 'files in the zip'));
      return clip(out.join('\n'));
    }
    if (CODE.test(name)) return clip(buf.toString('utf8'));
  } catch { /* unreadable file: the AI simply gets no text from it */ }
  return '';
}

async function gh(path: string) {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'projx' };
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  const r = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  return r.json();
}

/** README and up to 12 main code files at the pinned commit. */
export async function repoText(fullName: string, commit: string): Promise<string> {
  try {
    const tree = (await gh(`/repos/${fullName}/git/trees/${commit}?recursive=1`)) as { tree: { path: string; type: string; size?: number }[] };
    const files = tree.tree.filter((t) => t.type === 'blob' && CODE.test(t.path) && (t.size ?? 0) < 60_000 && !/node_modules|dist\/|build\/|vendor\/|\.min\./.test(t.path));
    const readme = files.filter((f) => /(^|\/)readme\.md$/i.test(f.path));
    const rest = files.filter((f) => !readme.includes(f)).sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
    const code = rest.slice(0, 12);
    const out: string[] = [];
    for (const f of [...readme, ...code]) {
      const r = await fetch(`https://raw.githubusercontent.com/${fullName}/${commit}/${f.path}`, { signal: AbortSignal.timeout(15000) });
      if (r.ok) out.push(`--- ${f.path}\n${cut(await r.text(), 8000)}`);
    }
    if (rest.length > code.length) out.push(notRead(rest.length - code.length, 'code files in the repository'));
    return clip(out.join('\n'));
  } catch { return repoTextZip(fullName, commit); }
}

/** Same as repoText, from codeload's zip: used when the API is rate-limited (no token on a shared host). */
async function repoTextZip(fullName: string, commit: string): Promise<string> {
  try {
    const zip = await repoZip(fullName, commit);
    if (!zip) return '';
    const files = Object.values(zip.files).map((f) => ({ f, path: f.name.replace(/^[^/]+\//, '') }))
      .filter(({ f, path }) => !f.dir && CODE.test(path) && !/node_modules|dist\/|build\/|vendor\/|\.min\.|lock\.json$/.test(path));
    const readme = files.filter((x) => /(^|\/)readme\.md$/i.test(x.path));
    const sized = await Promise.all(files.filter((x) => !readme.includes(x)).map(async (x) => ({ ...x, text: await x.f.async('string') })));
    const rest = sized.filter((x) => x.text.length < 60_000).sort((a, b) => b.text.length - a.text.length);
    const code = rest.slice(0, 12);
    const out: string[] = [];
    for (const x of readme) out.push(`--- ${x.path}\n${cut(await x.f.async('string'), 8000)}`);
    for (const x of code) out.push(`--- ${x.path}\n${cut(x.text, 8000)}`);
    if (rest.length > code.length) out.push(notRead(rest.length - code.length, 'code files in the repository'));
    return clip(out.join('\n'));
  } catch { return ''; }
}

/** Commits per author up to the pinned commit (last 100). Keys are author email and login. */
export async function gitContribution(fullName: string, commit: string): Promise<Record<string, { name: string; email: string | null; login: string | null; commits: number }> | null> {
  try {
    const list = (await gh(`/repos/${fullName}/commits?sha=${commit}&per_page=100`)) as { commit: { author: { name: string; email: string } }; author: { login: string } | null }[];
    const out: Record<string, { name: string; email: string | null; login: string | null; commits: number }> = {};
    for (const c of list) {
      const key = (c.commit.author.email || c.author?.login || c.commit.author.name).toLowerCase();
      out[key] ??= { name: c.commit.author.name, email: c.commit.author.email || null, login: c.author?.login ?? null, commits: 0 };
      out[key].commits++;
    }
    return out;
  } catch { return null; }
}

/** An n8n workflow export, cut down to what it does: nodes, their key settings and how they connect. null = not n8n. */
export function n8nOutline(json: string): string | null {
  try {
    const w = JSON.parse(json) as { name?: string; nodes?: { name: string; type: string; parameters?: Record<string, unknown> }[]; connections?: Record<string, { main?: { node: string }[][] }> };
    if (!Array.isArray(w.nodes) || !w.connections) return null;
    const short = (v: unknown) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 300 ? `${s.slice(0, 300)}…` : s; };
    const nodes = w.nodes.map((n) => `- ${n.name} (${n.type.replace(/^n8n-nodes-base\./, '')})${Object.entries(n.parameters ?? {}).filter(([k]) => !/^(options|position)$/.test(k)).slice(0, 6).map(([k, v]) => `\n    ${k}: ${short(v)}`).join('')}`);
    const flow = Object.entries(w.connections).flatMap(([from, c]) => (c.main ?? []).flat().map((t) => `${from} → ${t.node}`));
    return `n8n workflow: ${w.name ?? '(unnamed)'}\nNodes:\n${nodes.join('\n')}\nFlow:\n${flow.join('\n')}`;
  } catch { return null; }
}
