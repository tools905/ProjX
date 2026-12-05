import { describe, expect, it } from 'vitest';
import { combineRuns, installOnly, isBlockedAddress, isN8nUrl, linkRunResultSchema, OUTPUT_TAIL, planRun, projectDirs, tail } from './link-run';

describe('isBlockedAddress (SSRF guard)', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', 'localhost'])('blocks %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '172.32.0.1', '104.16.1.1', '2606:4700::1111'])('allows %s', (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });
});

describe('isN8nUrl', () => {
  it('recognises n8n hosts and webhook paths', () => {
    expect(isN8nUrl('https://team.app.n8n.cloud/webhook/abc')).toBe(true);
    expect(isN8nUrl('https://my-server.com/webhook-test/123')).toBe(true);
    expect(isN8nUrl('https://example.com/report')).toBe(false);
    expect(isN8nUrl('not a url')).toBe(false);
  });
});

describe('planRun', () => {
  it('runs real npm tests, build and start', () => {
    expect(planRun(['package.json', 'package-lock.json'], { scripts: { test: 'vitest run', build: 'tsc', start: 'node dist' } })).toEqual({ runtime: 'node', install: 'npm ci --no-audit --no-fund', build: 'npm run build', test: 'npm test', start: 'npm run start' });
  });
  it('ignores the npm init placeholder test and falls back to dev', () => {
    const p = planRun(['package.json'], { scripts: { test: 'echo "Error: no test specified" && exit 1', dev: 'vite' } })!;
    expect(p.test).toBeNull();
    expect(p.start).toBe('npm run dev');
    expect(p.install).toBe('npm install --no-audit --no-fund');
  });
  it('uses pnpm when its lockfile is there', () => {
    expect(planRun(['package.json', 'pnpm-lock.yaml'], { scripts: { test: 'jest' } })!.install).toBe('corepack enable && pnpm install');
  });
  it('detects Python with pytest and an entry file', () => {
    expect(planRun(['requirements.txt', 'app.py', 'tests'], null)).toMatchObject({ runtime: 'python', install: 'pip install -q -r requirements.txt', test: expect.stringContaining('pytest'), start: 'python app.py' });
  });
  it('returns null when nothing is runnable', () => {
    expect(planRun(['README.md', 'report.pdf'], null)).toBeNull();
  });
});

describe('tail and result format', () => {
  it('keeps the end of long output', () => {
    const t = tail('a'.repeat(5000) + 'END', 10);
    expect(t.endsWith('aaaaaaaEND')).toBe(true);
    expect(t).toContain('characters cut');
  });
  it('accepts a could_not_run result without a summary', () => {
    expect(linkRunResultSchema.parse({ kind: 'github', url: 'https://github.com/a/b', status: 'could_not_run', step: 'clone', output: '', error: 'not found', durationMs: 12, summary: null }).status).toBe('could_not_run');
  });
});

describe('subfolder projects', () => {
  it('finds client/ and server/, shallowest first, ignoring dependencies, examples and nested folders', () => {
    expect(projectDirs(['./server/package.json', './client/package.json', './client/node_modules/x/package.json', './server/scripts/app.py', './examples/demo/package.json', './.venv/lib/main.py', './apps/api/requirements.txt', './package.json', './notes/readme.md'])).toEqual(['client', 'server', 'apps/api']);
  });
  it('treats a root that only installs as worth looking below', () => {
    expect(installOnly(null)).toBe(true);
    expect(installOnly(planRun(['package.json'], {}))).toBe(true);
    expect(installOnly(planRun(['package.json'], { scripts: { test: 'jest' } }))).toBe(false);
  });
  it('fails the repo when any project fails, and names the folder', () => {
    const r = combineRuns([
      { dir: 'client', status: 'passed', step: 'test', output: 'ok', error: null },
      { dir: 'server', status: 'failed', step: 'install', output: 'boom', error: 'install failed (exit 1)' },
    ]);
    expect(r).toMatchObject({ status: 'failed', step: 'install', error: 'server: install failed (exit 1)' });
    expect(r.output).toContain('== client: passed at test');
  });
  it('passes when one project passes and another could not run, and stays within the output limit', () => {
    const r = combineRuns([
      { dir: 'a', status: 'could_not_run', step: 'detect', output: 'x'.repeat(9000), error: 'no' },
      { dir: 'b', status: 'passed', step: 'test', output: 'y'.repeat(9000), error: null },
      { dir: 'c', status: 'passed', step: 'test', output: 'z'.repeat(9000), error: null },
    ], ['d']);
    expect(r.status).toBe('passed');
    expect(r.output).toContain('Not run (limit of 3 projects): d');
    expect(r.output.length).toBeLessThanOrEqual(OUTPUT_TAIL);
  });
});
