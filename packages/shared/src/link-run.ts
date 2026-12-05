import { z } from 'zod';

/**
 * Link runner (F-EVAL, Person A in docs/planning/09-work-split.md): one result per submitted GitHub or n8n link.
 * This is the format both halves agreed on. The evaluation reads it and marks only on what actually ran.
 */
export const LINK_RUN_STATUS = ['passed', 'failed', 'could_not_run'] as const;
export type LinkRunStatus = (typeof LINK_RUN_STATUS)[number];

export const linkFeatureSchema = z.object({ name: z.string(), evidence: z.enum(['worked', 'failed', 'not_shown']), note: z.string() });
export const linkSummarySchema = z.object({ summary: z.string(), features: z.array(linkFeatureSchema) });
export type LinkSummary = z.infer<typeof linkSummarySchema>;

export const linkRunResultSchema = z.object({
  kind: z.enum(['github', 'n8n']),
  url: z.string(),
  status: z.enum(LINK_RUN_STATUS),
  /** The last step that ran: clone, install, build, test, start, request. */
  step: z.string(),
  /** Tail of the output of the last step (at most OUTPUT_TAIL characters). */
  output: z.string(),
  error: z.string().nullable(),
  durationMs: z.number().int().nonnegative(),
  /** GitHub only: what the project does and which core features the run showed working. Null when the AI is offline. */
  summary: linkSummarySchema.nullable(),
});
export type LinkRunResult = z.infer<typeof linkRunResultSchema>;

export const OUTPUT_TAIL = 4000;
/** The end of long output is what explains a failure, so the tail is kept. */
export const tail = (s: string, n = OUTPUT_TAIL) => (s.length > n ? `[…${s.length - n} characters cut]\n${s.slice(-n)}` : s);

/** n8n links are webhook or workflow URLs: an n8n host, or a /webhook path. */
export function isN8nUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return /(^|\.)n8n\.|n8n/i.test(u.hostname) || /\/webhook(-test)?\//i.test(u.pathname);
  } catch { return false; }
}

/** SSRF guard: true for loopback, private, link-local, CGNAT, multicast and reserved addresses (IPv4 and IPv6). */
export function isBlockedAddress(ip: string): boolean {
  const v4 = ip.replace(/^::ffff:/i, '');
  const m = v4.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const x = ip.toLowerCase();
  if (!x.includes(':')) return true; // not an IP at all: refuse
  return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x);
}

export type RunPlan = { runtime: 'node' | 'python'; install: string; build: string | null; test: string | null; start: string | null; /** A web app: it passes only if it stays up. */ server?: boolean };

const PY_ENTRIES = ['main.py', 'app.py', 'manage.py', 'streamlit_app.py'];
export const pythonEntry = (files: string[]) => PY_ENTRIES.find((f) => files.includes(f)) ?? null;
const WATCH = /\s--watch(All)?(=true)?(?=\s|$)/g;

/** A test script left in watch mode never ends. Returns it rewritten to run once, or null if it already does. */
function runOnce(script: string): string | null {
  const once = script.replace(WATCH, '').replace(/\bvitest\s+watch\b/, 'vitest run');
  return once === script ? null : `export PATH="$PWD/node_modules/.bin:$PATH"; ${once}`;
}

/** How to start a Python entry file. Web frameworks need their own server command when the file has no run block. */
function pythonStart(entry: string, source: string): { start: string; extraInstall?: string; server?: boolean } {
  if (entry === 'manage.py') return { start: 'python manage.py runserver 0.0.0.0:8000', server: true };
  if (/^\s*(import|from)\s+streamlit\b/m.test(source)) return { start: `streamlit run ${entry} --server.headless true`, server: true };
  const module = entry.replace(/\.py$/, '');
  const fast = source.match(/^(\w+)\s*(?::\s*\w+\s*)?=\s*FastAPI\(/m)?.[1];
  if (fast) return /\buvicorn\.run\(/.test(source) ? { start: `python ${entry}`, server: true } : { start: `uvicorn ${module}:${fast} --port 8000`, extraInstall: 'pip install -q uvicorn', server: true };
  const flask = source.match(/^(\w+)\s*=\s*Flask\(/m)?.[1];
  if (flask) return new RegExp(`\\b${flask}\\.run\\(`).test(source) ? { start: `python ${entry}`, server: true } : { start: `flask --app ${module} run --port 8000`, server: true };
  return { start: `python ${entry}` };
}

/**
 * Which commands to run for a project folder. `files` = names in it; `pkg` = package.json if any; `py` = the Python entry file's source.
 * Null when there is nothing we know how to run.
 */
export function planRun(files: string[], pkg: { scripts?: Record<string, string> } | null, py?: { source: string }): RunPlan | null {
  const has = (f: string) => files.includes(f);
  if (pkg) {
    const s = pkg.scripts ?? {};
    const pm = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : 'npm';
    const install = pm === 'npm' ? (has('package-lock.json') ? 'npm ci --no-audit --no-fund' : 'npm install --no-audit --no-fund') : `corepack enable && ${pm} install`;
    const run = (k: string) => (pm === 'npm' ? `npm run ${k}` : `${pm} run ${k}`);
    const realTest = s.test && !/no test specified/.test(s.test);
    return { runtime: 'node', install, build: s.build ? run('build') : null, test: realTest ? runOnce(s.test!) ?? (pm === 'npm' ? 'npm test' : `${pm} test`) : null, start: s.start ? run('start') : s.dev ? run('dev') : null };
  }
  if (has('requirements.txt') || has('pyproject.toml') || files.some((f) => f.endsWith('.py'))) {
    const install = has('requirements.txt') ? 'pip install -q -r requirements.txt' : has('pyproject.toml') ? 'pip install -q .' : 'true';
    const tests = has('tests') || has('test') || files.some((f) => /^test_.*\.py$|_test\.py$/.test(f));
    const entry = pythonEntry(files);
    const run = entry ? pythonStart(entry, py?.source ?? '') : null;
    return { runtime: 'python', install: run?.extraInstall ? `${install} && ${run.extraInstall}` : install, build: null, test: tests ? 'pip install -q pytest && python -m pytest -q' : null, start: run?.start ?? null, ...(run?.server ? { server: true } : {}) };
  }
  return null;
}

/** Files that mark a folder as a project. The sandbox lists these when the repo root has nothing to run. */
export const PROJECT_MARKERS = ['package.json', 'requirements.txt', 'pyproject.toml', 'main.py', 'app.py', 'manage.py', 'streamlit_app.py'] as const;
export const MAX_PROJECTS = 3;
const IGNORED_DIR = /(^|\/)(node_modules|vendor|venv|\.[^/]+|dist|build|examples?|__pycache__|site-packages)(\/|$)/i;

/** True when a plan only installs: it says nothing about whether the code works, so subfolders are worth a look. */
export const installOnly = (p: RunPlan | null) => !p || (!p.build && !p.test && !p.start);

/**
 * Project folders below the root (client/, server/, apps/web/ ...), from paths of marker files.
 * Shallowest first; a folder inside an already chosen project is left to that project.
 */
export function projectDirs(paths: string[]): string[] {
  const dirs = new Set<string>();
  for (const raw of paths) {
    const parts = raw.trim().replace(/^\.\//, '').split('/');
    const file = parts.pop()!;
    const dir = parts.join('/');
    if (dir && (PROJECT_MARKERS as readonly string[]).includes(file) && !IGNORED_DIR.test(dir)) dirs.add(dir);
  }
  const sorted = [...dirs].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return sorted.filter((d, i) => !sorted.slice(0, i).some((up) => d.startsWith(`${up}/`)));
}

export type ProjectRun = { dir: string; status: LinkRunStatus; step: string; output: string; error: string | null };

/** One result for a repo with several projects: any failure fails it; otherwise one pass is enough. Each folder stays visible. */
export function combineRuns(runs: ProjectRun[], skipped: string[] = []): Omit<ProjectRun, 'dir'> {
  const worst = runs.find((r) => r.status === 'failed') ?? runs.find((r) => r.status === 'passed') ?? runs[0]!;
  const share = Math.floor(OUTPUT_TAIL / runs.length) - 150;
  const output = [
    ...(skipped.length ? [`Not run (limit of ${MAX_PROJECTS} projects): ${skipped.join(', ')}`] : []),
    ...runs.map((r) => `== ${r.dir}: ${r.status} at ${r.step}\n${tail(r.output, share)}`),
  ].join('\n');
  const errors = runs.filter((r) => r.error).map((r) => `${r.dir}: ${r.error}`);
  return { status: worst.status, step: worst.step, output, error: errors.length ? errors.join('; ') : null };
}

/** Links students paste by mistake: they can never answer a call, so they are explained instead of called. */
export function n8nLinkProblem(url: string): string | null {
  let path: string;
  try { path = new URL(url.trim()).pathname; } catch { return null; }
  if (/^\/webhook-test\//i.test(path)) return 'This is an n8n test URL, which only works while the editor is listening. Submit the production webhook URL (/webhook/…) of an active workflow.';
  if (/^\/workflow\/[\w-]+/i.test(path)) return 'This is a link to the n8n editor, not a webhook. Submit the production webhook URL (/webhook/…) of an active workflow.';
  return null;
}

/** Reads n8n's 404: the webhook only takes GET, or nothing is registered at this address. Null for any other answer. */
export function n8nNotRegistered(status: number, body: string): 'use_get' | 'not_active' | null {
  if (status !== 404) return null;
  if (/not registered for POST requests.*GET request/i.test(body)) return 'use_get';
  return /requested webhook .* is not registered/i.test(body) ? 'not_active' : null;
}

/** A GET webhook gets the sample as query parameters. */
export function withQuery(url: URL, sample: unknown): URL {
  const out = new URL(url);
  for (const [k, v] of Object.entries((sample ?? { test: true }) as Record<string, unknown>)) out.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  return out;
}
