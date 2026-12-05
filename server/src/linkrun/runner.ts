import { lookup } from 'node:dns/promises';
import { CommandExitError, Sandbox, TimeoutError } from 'e2b';
import { isBlockedAddress, planRun, tail, type LinkRunResult, type RunPlan } from '@projx/shared';
import { env } from '../env';

/**
 * Runs student code ONLY inside an E2B sandbox (a throwaway microVM). The API process never executes it, and no
 * ProjX secret is passed in: the sandbox gets no envs, and the repo is public, so cloning needs no token.
 */
const SANDBOX_MS = 12 * 60_000; // hard cap: E2B kills the VM after this even if we crash
const STEP_MS: Record<string, number> = { clone: 90_000, install: 300_000, build: 240_000, test: 240_000 };
const START_S = 10; // a start command that stays up this long counts as running

type Step = { step: string; ok: boolean; exitCode: number | null; output: string; timedOut: boolean };

async function exec(sbx: Sandbox, step: string, cmd: string, cwd = '/home/user/repo', timeoutMs = STEP_MS[step] ?? 120_000): Promise<Step> {
  try {
    const r = await sbx.commands.run(cmd, { cwd, timeoutMs });
    return { step, ok: true, exitCode: r.exitCode, output: `${r.stdout}\n${r.stderr}`.trim(), timedOut: false };
  } catch (e) {
    if (e instanceof CommandExitError) return { step, ok: false, exitCode: e.exitCode, output: `${e.stdout}\n${e.stderr}`.trim(), timedOut: false };
    if (e instanceof TimeoutError) return { step, ok: false, exitCode: null, output: '', timedOut: true };
    throw e;
  }
}

const failMsg = (s: Step) => (s.timedOut ? `${s.step} timed out after ${Math.round((STEP_MS[s.step] ?? 120_000) / 1000)} s` : `${s.step} failed (exit ${s.exitCode})`);

export type GithubRun = { result: Omit<LinkRunResult, 'summary'>; log: string };

/** Clones the repo at the pinned commit and runs tests, else build, else start. */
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
    // Fetch just the pinned commit (what the receipt shows), not whatever the branch says today.
    const clone = await exec(sbx, 'clone', `git init -q repo && cd repo && git remote add origin https://github.com/${fullName}.git && git fetch -q --depth 1 origin ${commit} && git checkout -q FETCH_HEAD`, '/home/user');
    if (!clone.ok) return done('could_not_run', 'clone', clone.output, /not found|could not read|Repository not found/i.test(clone.output) ? 'Repository not found or private.' : failMsg(clone), clone.output);

    const ls = await exec(sbx, 'list', 'ls -A');
    const files = ls.output.split('\n').map((f) => f.trim()).filter(Boolean);
    const pkgRaw = files.includes('package.json') ? (await exec(sbx, 'list', 'cat package.json')).output : null;
    let pkg: { scripts?: Record<string, string> } | null = null;
    try { pkg = pkgRaw ? JSON.parse(pkgRaw) : null; } catch { return done('could_not_run', 'install', '', 'package.json is not valid JSON.', ''); }
    const plan: RunPlan | null = planRun(files, pkg);
    if (!plan) return done('could_not_run', 'detect', files.join('\n'), 'No runnable project found (no package.json, requirements.txt or Python files at the top level).', '');

    const log: string[] = [`$ ${plan.install}`];
    const install = await exec(sbx, 'install', plan.install);
    log.push(tail(install.output, 1500));
    if (!install.ok) return done('failed', 'install', install.output, failMsg(install), log.join('\n'));

    if (plan.build) {
      const b = await exec(sbx, 'build', plan.build);
      log.push(`$ ${plan.build}`, tail(b.output, 1500));
      if (!b.ok) return done('failed', 'build', b.output, failMsg(b), log.join('\n'));
    }
    if (plan.test) {
      const t = await exec(sbx, 'test', plan.test);
      log.push(`$ ${plan.test}`, tail(t.output, 2000));
      return t.ok ? done('passed', 'test', t.output, null, log.join('\n')) : done('failed', 'test', t.output, failMsg(t), log.join('\n'));
    }
    if (plan.start) {
      // `timeout` exits 124 when the app was still running after START_S seconds: that is a pass for a server.
      const s = await exec(sbx, 'start', `timeout ${START_S} ${plan.start}; echo "__EXIT=$?"`, undefined, (START_S + 30) * 1000);
      const code = Number(s.output.match(/__EXIT=(\d+)/)?.[1] ?? -1);
      const out = s.output.replace(/__EXIT=\d+\s*$/, '').trim();
      log.push(`$ ${plan.start}`, tail(out, 2000));
      if (code === 124 || code === 0) return done('passed', 'start', out, null, log.join('\n'));
      return done('failed', 'start', out, `start exited with code ${code} within ${START_S} s`, log.join('\n'));
    }
    // Installed (and built) but nothing to run: the build is the evidence.
    return done('passed', plan.build ? 'build' : 'install', install.output, null, log.join('\n'));
  } catch (e) {
    return done('could_not_run', 'sandbox', '', `Sandbox error: ${(e as Error).message}`, '');
  } finally {
    await sbx?.kill().catch(() => undefined);
  }
}

/** Calls an n8n webhook with a sample JSON body. Only public https hosts; redirects are not followed (SSRF guard). */
export async function runN8n(url: string, sample: unknown): Promise<Omit<LinkRunResult, 'summary'>> {
  const t0 = Date.now();
  const res = (status: LinkRunResult['status'], output: string, error: string | null) => ({ kind: 'n8n' as const, url, status, step: 'request', output: tail(output), error, durationMs: Date.now() - t0 });
  let u: URL;
  try { u = new URL(url.trim()); } catch { return res('could_not_run', '', 'Not a valid link.'); }
  if (u.protocol !== 'https:') return res('could_not_run', '', 'Only https links are called.');
  if (u.username || u.password) return res('could_not_run', '', 'Links with credentials are not called.');
  let addrs: { address: string }[];
  try { addrs = await lookup(u.hostname, { all: true }); } catch { return res('could_not_run', '', `Host ${u.hostname} not found.`); }
  if (!addrs.length || addrs.some((a) => isBlockedAddress(a.address))) return res('could_not_run', '', 'Address not allowed (private or local network).');
  try {
    const r = await fetch(u, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', 'User-Agent': 'projx-link-runner' }, body: JSON.stringify(sample ?? { test: true }), signal: AbortSignal.timeout(30_000) });
    const body = (await r.text()).slice(0, 20_000);
    if (r.status >= 300 && r.status < 400) return res('failed', '', `Redirected (HTTP ${r.status}); redirects are not followed.`);
    return r.ok ? res('passed', body, null) : res('failed', body, `HTTP ${r.status}`);
  } catch (e) {
    const timeout = (e as Error).name === 'TimeoutError';
    return res(timeout ? 'failed' : 'could_not_run', '', timeout ? 'No answer within 30 s.' : `Request failed: ${(e as Error).message}`);
  }
}
