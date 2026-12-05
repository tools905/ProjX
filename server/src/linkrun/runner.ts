import { lookup } from 'node:dns/promises';
import { CommandExitError, Sandbox, TimeoutError } from 'e2b';
import { combineRuns, installOnly, isBlockedAddress, MAX_PROJECTS, n8nLinkProblem, n8nNotRegistered, withQuery, planRun, PROJECT_MARKERS, projectDirs, pythonEntry, tail, type LinkRunResult, type ProjectRun, type RunPlan } from '@projx/shared';
import { env } from '../env';

/**
 * Runs student code ONLY inside an E2B sandbox (a throwaway microVM). The API process never executes it, and no
 * ProjX secret is passed in: the sandbox gets no envs, and the repo is public, so cloning needs no token.
 */
const SANDBOX_MS = 12 * 60_000; // hard cap: E2B kills the VM after this even if we crash
const STEP_MS: Record<string, number> = { clone: 90_000, install: 300_000, build: 240_000, test: 240_000 };
/** pip puts console scripts (streamlit, uvicorn, flask) here. */
const PY_PATH = 'export PATH="$HOME/.local/bin:$PATH";';
const START_S = 10; // a start command that stays up this long counts as running
const BUDGET_MS = 11 * 60_000; // all projects of one repo share this, inside the sandbox cap

type Step = { step: string; ok: boolean; exitCode: number | null; output: string; timedOut: boolean; limitMs: number };

const limit = (step: string) => STEP_MS[step] ?? 120_000;

async function exec(sbx: Sandbox, step: string, cmd: string, cwd = '/home/user/repo', timeoutMs = limit(step)): Promise<Step> {
  try {
    const r = await sbx.commands.run(cmd, { cwd, timeoutMs });
    return { step, ok: true, exitCode: r.exitCode, output: `${r.stdout}\n${r.stderr}`.trim(), timedOut: false, limitMs: timeoutMs };
  } catch (e) {
    if (e instanceof CommandExitError) return { step, ok: false, exitCode: e.exitCode, output: `${e.stdout}\n${e.stderr}`.trim(), timedOut: false, limitMs: timeoutMs };
    if (e instanceof TimeoutError) return { step, ok: false, exitCode: null, output: '', timedOut: true, limitMs: timeoutMs };
    throw e;
  }
}

const failMsg = (s: Step) => (s.timedOut ? `${s.step} timed out after ${Math.round(s.limitMs / 1000)} s` : `${s.step} failed (exit ${s.exitCode})`);

type Detected = { files: string[]; plan: RunPlan | null; badPackage: boolean };

async function detect(sbx: Sandbox, cwd: string): Promise<Detected> {
  const ls = await exec(sbx, 'list', 'ls -A', cwd);
  const files = ls.output.split('\n').map((f) => f.trim()).filter(Boolean);
  if (!files.includes('package.json')) {
    const entry = pythonEntry(files); // one of a fixed list of names, so safe in a command
    const source = entry ? (await exec(sbx, 'list', `head -c 100000 ${entry}`, cwd)).output : '';
    return { files, plan: planRun(files, null, { source }), badPackage: false };
  }
  try {
    return { files, plan: planRun(files, JSON.parse((await exec(sbx, 'list', 'cat package.json', cwd)).output)), badPackage: false };
  } catch { return { files, plan: null, badPackage: true }; }
}

type Outcome = Omit<ProjectRun, 'dir'> & { log: string };

/** Install, then tests, else build, else start, for one project folder. `deadline` is shared by all folders of the repo. */
async function runProject(sbx: Sandbox, cwd: string, d: Detected, deadline: number): Promise<Outcome> {
  const log: string[] = [];
  const end = (status: ProjectRun['status'], step: string, output: string, error: string | null): Outcome => ({ status, step, output, error, log: log.join('\n') });
  if (d.badPackage) return end('could_not_run', 'install', '', 'package.json is not valid JSON.');
  const plan = d.plan;
  if (!plan) return end('could_not_run', 'detect', d.files.join('\n'), 'No runnable project found (no package.json, requirements.txt or Python files).');

  const step = async (name: string, cmd: string, shown = cmd, keep = 2000, max = limit(name)): Promise<Step | null> => {
    const left = deadline - Date.now();
    if (left < 5000) return null;
    const r = await exec(sbx, name, cmd, cwd, Math.min(max, left));
    log.push(`$ ${shown}`, tail(r.output, keep));
    return r;
  };
  const outOfTime = (name: string) => end('could_not_run', name, '', 'Ran out of time for this repository before this step.');

  const install = await step('install', plan.install, plan.install, 1500);
  if (!install) return outOfTime('install');
  if (!install.ok) return end('failed', 'install', install.output, failMsg(install));
  let built: string | null = null;
  if (plan.build) {
    const b = await step('build', plan.build, plan.build, 1500);
    if (!b) return outOfTime('build');
    if (!b.ok) return end('failed', 'build', b.output, failMsg(b));
    built = b.output;
  }
  if (plan.test) {
    const t = await step('test', `export CI=true; ${PY_PATH} ${plan.test}`, plan.test); // CI=true: test runners run once
    if (!t) return outOfTime('test');
    return t.ok ? end('passed', 'test', t.output, null) : end('failed', 'test', t.output, failMsg(t));
  }
  if (plan.start) {
    // `timeout` exits 124 when the app was still running after START_S seconds: that is a pass for a server.
    const s = await step('start', `${PY_PATH} timeout ${START_S} env PYTHONUNBUFFERED=1 ${plan.start}; echo "__EXIT=$?"`, plan.start, 2000, (START_S + 30) * 1000);
    if (!s) return outOfTime('start');
    const code = Number(s.output.match(/__EXIT=(\d+)/)?.[1] ?? -1);
    const out = s.output.replace(/__EXIT=\d+\n?/, '').trim(); // stderr follows stdout, so the marker can be mid-text
    if (code === 124 || (code === 0 && !plan.server)) return end('passed', 'start', out, null);
    return end('failed', 'start', out, code === 0 ? `the web app exited within ${START_S} s, so nothing was served` : `start exited with code ${code} within ${START_S} s`);
  }
  // Installed (and built) but nothing to run: the build is the evidence.
  return end('passed', built === null ? 'install' : 'build', built ?? install.output, null);
}

export type GithubRun = { result: Omit<LinkRunResult, 'summary'>; log: string };

/** Clones the repo at the pinned commit and runs the root project, or the projects in its subfolders. */
export async function runGithub(url: string, fullName: string, commit: string): Promise<GithubRun> {
  const t0 = Date.now();
  const base = { kind: 'github' as const, url };
  const done = (status: LinkRunResult['status'], step: string, output: string, error: string | null, log: string): GithubRun =>
    ({ result: { ...base, status, step, output: tail(output), error, durationMs: Date.now() - t0 }, log });
  if (!env.E2B_API_KEY) return done('could_not_run', 'setup', '', 'Runner not configured (no E2B_API_KEY).', '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(fullName) || !/^[0-9a-f]{7,40}$/i.test(commit)) return done('could_not_run', 'clone', '', 'Not a valid repository and commit.', '');

  let sbx: Sandbox | null = null;
  try {
    sbx = await Sandbox.create({ apiKey: env.E2B_API_KEY, timeoutMs: SANDBOX_MS });
    const deadline = Date.now() + BUDGET_MS;
    // Fetch just the pinned commit (what the receipt shows), not whatever the branch says today.
    const clone = await exec(sbx, 'clone', `git init -q repo && cd repo && git remote add origin https://github.com/${fullName}.git && git fetch -q --depth 1 origin ${commit} && git checkout -q FETCH_HEAD`, '/home/user');
    if (!clone.ok) return done('could_not_run', 'clone', clone.output, /not found|could not read|Repository not found/i.test(clone.output) ? 'Repository not found or private.' : failMsg(clone), clone.output);

    const root = await detect(sbx, '/home/user/repo');
    let dirs: string[] = [];
    if (!root.badPackage && installOnly(root.plan)) {
      const names = PROJECT_MARKERS.map((m) => `-name ${m}`).join(' -o ');
      const found = await exec(sbx, 'list', `find . -mindepth 2 -maxdepth 3 -type f \\( ${names} \\) -not -path '*/node_modules/*'`);
      dirs = projectDirs(found.output.split('\n'));
    }
    if (!dirs.length) {
      const r = await runProject(sbx, '/home/user/repo', root, deadline);
      return done(r.status, r.step, r.output, r.error, r.log);
    }

    const runs: ProjectRun[] = [];
    const logs: string[] = [];
    for (const dir of dirs.slice(0, MAX_PROJECTS)) {
      const cwd = `/home/user/repo/${dir}`;
      const { log, ...r } = await runProject(sbx, cwd, await detect(sbx, cwd), deadline);
      runs.push({ dir, ...r });
      logs.push(`== ${dir}: ${r.status} at ${r.step}`, tail(log, Math.floor(6000 / Math.min(dirs.length, MAX_PROJECTS))));
    }
    const all = combineRuns(runs, dirs.slice(MAX_PROJECTS));
    return done(all.status, all.step, all.output, all.error, logs.join('\n'));
  } catch (e) {
    return done('could_not_run', 'sandbox', '', `Sandbox error: ${(e as Error).message}`, '');
  } finally {
    await sbx?.kill().catch(() => undefined);
  }
}

/** Calls an n8n webhook with a sample JSON body (or as a GET with query parameters, if the webhook only takes GET). Only public https hosts; redirects are not followed (SSRF guard). */
export async function runN8n(url: string, sample: unknown): Promise<Omit<LinkRunResult, 'summary'>> {
  const t0 = Date.now();
  const res = (status: LinkRunResult['status'], output: string, error: string | null) => ({ kind: 'n8n' as const, url, status, step: 'request', output: tail(output), error, durationMs: Date.now() - t0 });
  let u: URL;
  try { u = new URL(url.trim()); } catch { return res('could_not_run', '', 'Not a valid link.'); }
  if (u.protocol !== 'https:') return res('could_not_run', '', 'Only https links are called.');
  if (u.username || u.password) return res('could_not_run', '', 'Links with credentials are not called.');
  const mistake = n8nLinkProblem(url);
  if (mistake) return res('could_not_run', '', mistake);
  let addrs: { address: string }[];
  try { addrs = await lookup(u.hostname, { all: true }); } catch { return res('could_not_run', '', `Host ${u.hostname} not found.`); }
  if (!addrs.length || addrs.some((a) => isBlockedAddress(a.address))) return res('could_not_run', '', 'Address not allowed (private or local network).');
  const call = async (target: URL, init: RequestInit) => {
    const r = await fetch(target, { ...init, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    return { status: r.status, ok: r.ok, body: (await r.text()).slice(0, 20_000) };
  };
  const agent = { 'User-Agent': 'projx-link-runner' };
  try {
    let r = await call(u, { method: 'POST', headers: { ...agent, 'Content-Type': 'application/json' }, body: JSON.stringify(sample ?? { test: true }) });
    // Same host as checked above; only the method and query change.
    if (n8nNotRegistered(r.status, r.body) === 'use_get') r = await call(withQuery(u, sample), { method: 'GET', headers: agent });
    if (r.status >= 300 && r.status < 400) return res('failed', '', `Redirected (HTTP ${r.status}); redirects are not followed.`);
    if (n8nNotRegistered(r.status, r.body) === 'not_active') return res('could_not_run', r.body, 'No active webhook at this address. Activate the workflow in n8n and submit its production webhook URL.');
    return r.ok ? res('passed', r.body, null) : res('failed', r.body, `HTTP ${r.status}`);
  } catch (e) {
    const timeout = (e as Error).name === 'TimeoutError';
    return res(timeout ? 'failed' : 'could_not_run', '', timeout ? 'No answer within 30 s.' : `Request failed: ${(e as Error).message}`);
  }
}
