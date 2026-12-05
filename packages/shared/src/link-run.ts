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

export type RunPlan = { runtime: 'node' | 'python'; install: string; build: string | null; test: string | null; start: string | null };

/**
 * Which commands to run for a repo, from its top-level files. `files` = names at the repo root; `pkg` = package.json if any.
 * Null when there is nothing we know how to run.
 */
export function planRun(files: string[], pkg: { scripts?: Record<string, string> } | null): RunPlan | null {
  const has = (f: string) => files.includes(f);
  if (pkg) {
    const s = pkg.scripts ?? {};
    const pm = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : 'npm';
    const install = pm === 'npm' ? (has('package-lock.json') ? 'npm ci --no-audit --no-fund' : 'npm install --no-audit --no-fund') : `corepack enable && ${pm} install`;
    const run = (k: string) => (pm === 'npm' ? `npm run ${k}` : `${pm} run ${k}`);
    const realTest = s.test && !/no test specified/.test(s.test);
    return { runtime: 'node', install, build: s.build ? run('build') : null, test: realTest ? (pm === 'npm' ? 'npm test' : `${pm} test`) : null, start: s.start ? run('start') : s.dev ? run('dev') : null };
  }
  const py = has('requirements.txt') || has('pyproject.toml') || files.some((f) => f.endsWith('.py'));
  if (py) {
    const install = has('requirements.txt') ? 'pip install -q -r requirements.txt' : has('pyproject.toml') ? 'pip install -q .' : 'true';
    const tests = has('tests') || has('test') || files.some((f) => /^test_.*\.py$|_test\.py$/.test(f));
    const entry = ['main.py', 'app.py', 'manage.py'].find(has);
    return { runtime: 'python', install, build: null, test: tests ? 'pip install -q pytest && python -m pytest -q' : null, start: entry ? (entry === 'manage.py' ? 'python manage.py runserver 0.0.0.0:8000' : `python ${entry}`) : null };
  }
  return null;
}
