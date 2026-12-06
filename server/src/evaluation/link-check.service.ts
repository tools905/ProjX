import { Injectable, Logger } from '@nestjs/common';
import type { LinkCheck } from '@projx/shared';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { lsRemote } from '../ai/github-public';
import { env } from '../env';

const MAX_LINKS = 6;
const TIMEOUT_MS = 10_000;
const URL_RE = /https?:\/\/[^\s<>"'()\]]+/gi;

/** Private, loopback and link-local addresses: never fetched for a student's link (no reaching the server's own network). */
function privateIp(ip: string) {
  if (ip === '::1' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return true;
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168);
}

/**
 * Tests the links a project submitted (5 Dec 2026). This built-in engine checks that each link is real and answers:
 * a GitHub repository exists and is public, an n8n webhook or any other URL responds without an error.
 * Person A's runner (cloning a repo and running its tests, calling an n8n workflow with sample input) replaces
 * `run()` and returns the same LinkCheck shape, so marking and the screens need no change.
 */
@Injectable()
export class LinkCheckService {
  private log = new Logger('LinkCheck');

  /** Links worth testing: the submitted URL/repo answers first, then links written inside the documents. */
  pick(answers: string[], texts: string[]): string[] {
    const all = [...answers, ...texts.flatMap((t) => t.match(URL_RE) ?? [])].map((u) => u.replace(/[.,;:!?]+$/, ''));
    const keep = all.filter((u) => /\/\/(www\.)?github\.com\/[^/]+\/[^/\s]+|n8n|webhook|hook|\.app\/|vercel|netlify|streamlit|onrender|huggingface|loom\.com|youtu/i.test(u) || answers.includes(u));
    return [...new Set(keep)].slice(0, MAX_LINKS);
  }

  async checkAll(urls: string[]): Promise<LinkCheck[]> {
    return Promise.all(urls.map((u) => this.run(u).catch((e) => this.result(u, 'not_run', `Could not be tested: ${(e as Error).message}`, 0))));
  }

  private kind(url: string): LinkCheck['kind'] { return /github\.com/i.test(url) ? 'github' : /n8n|webhook/i.test(url) ? 'n8n' : 'link'; }
  private result(url: string, status: LinkCheck['status'], detail: string, ms: number, output?: string): LinkCheck {
    return { url, kind: this.kind(url), status, detail, ms, checkedAt: new Date().toISOString(), ...(output ? { output: output.slice(0, 800) } : {}) };
  }

  /** The engine seam: one link in, one LinkCheck out. */
  async run(url: string): Promise<LinkCheck> {
    const t0 = Date.now();
    let u: URL;
    try { u = new URL(url); } catch { return this.result(url, 'failed', 'Not a valid link.', 0); }
    if (!/^https?:$/.test(u.protocol)) return this.result(url, 'failed', 'Only http and https links can be tested.', 0);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!env.LINK_CHECK_ALLOW_PRIVATE) {
      const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((x) => x.address);
      if (!ips.length) return this.result(url, 'failed', `The address ${host} does not exist.`, Date.now() - t0);
      if (ips.some(privateIp)) return this.result(url, 'not_run', 'Private or local address: not tested.', Date.now() - t0);
    }
    const gh = u.hostname === 'github.com' && u.pathname.split('/').filter(Boolean);
    if (gh && gh.length >= 2) {
      const [owner, repo] = gh as [string, string];
      const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'projx' };
      if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
      const r = await fetch(`https://api.github.com/repos/${owner}/${repo.replace(/\.git$/, '')}`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
      if (!r) return this.result(url, 'not_run', 'GitHub could not be reached.', Date.now() - t0);
      if (r.status === 404) return this.result(url, 'failed', 'Repository not found or private (404).', Date.now() - t0);
      if (!r.ok) {
        // API rate-limited (no token on a shared host): git's own endpoint still says whether the repo is public.
        const ref = await lsRemote(`${owner}/${repo.replace(/\.git$/, '')}`).catch(() => undefined);
        if (ref === undefined) return this.result(url, 'not_run', `GitHub answered ${r.status}.`, Date.now() - t0);
        if (!ref) return this.result(url, 'failed', 'Repository not found, private or empty.', Date.now() - t0);
        return this.result(url, 'passed', `Public repository found (branch ${ref.branch}, commit ${ref.commit.slice(0, 7)}). Its code was read; it was not run.`, Date.now() - t0);
      }
      const j = (await r.json()) as { default_branch?: string; size?: number; pushed_at?: string };
      if (!j.size) return this.result(url, 'failed', 'Repository is empty.', Date.now() - t0);
      return this.result(url, 'passed', `Public repository found (branch ${j.default_branch}, last push ${j.pushed_at?.slice(0, 10)}). Its code was read; it was not run.`, Date.now() - t0);
    }
    // Redirects are not followed (a public link could forward to a private address); where it points is reported.
    const r = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'projx-link-check' } })
      .catch((e: Error) => ({ error: e.name === 'TimeoutError' ? `No answer within ${TIMEOUT_MS / 1000} s.` : `Could not connect (${e.message}).` }));
    const ms = Date.now() - t0;
    if ('error' in r) return this.result(url, 'failed', r.error, ms);
    const body = (await r.text().catch(() => '')).replace(/\s+/g, ' ').trim();
    if (r.status >= 300 && r.status < 400) return this.result(url, 'passed', `Answered ${r.status}: it forwards to ${r.headers.get('location') ?? 'another page'}.`, ms);
    if (r.ok) return this.result(url, 'passed', `Answered ${r.status} in ${ms} ms.`, ms, body);
    return this.result(url, 'failed', `Answered with an error: ${r.status} ${r.statusText}.`, ms, body);
  }
}
