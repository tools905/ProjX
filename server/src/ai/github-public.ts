import JSZip from 'jszip';

/**
 * Public GitHub without the REST API (5 Dec 2026). The API allows 60 calls an hour per IP without a token, and a
 * shared host like Render runs out, which showed up as "GitHub is busy" / "GitHub answered 403". Git's own HTTP
 * endpoint and codeload are not under that limit, so these are the fallback whenever the API refuses.
 */

/** Default branch and its latest commit, from git's smart-HTTP ref list. null = not found, private or empty. */
export async function lsRemote(fullName: string, timeoutMs = 10_000): Promise<{ branch: string; commit: string } | null> {
  const r = await fetch(`https://github.com/${fullName}.git/info/refs?service=git-upload-pack`, {
    headers: { 'User-Agent': 'git/2.43.0 projx' }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs),
  });
  // GitHub answers 401 (asks for a login) for private and missing repositories alike.
  if (r.status === 401 || r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const body = await r.text();
  const head = body.match(/([0-9a-f]{40}) HEAD\0[^\n]*symref=HEAD:refs\/heads\/(\S+)/);
  if (head) return { commit: head[1]!, branch: head[2]! };
  const any = body.match(/([0-9a-f]{40}) refs\/heads\/(\S+)/);
  return any ? { commit: any[1]!, branch: any[2]! } : null;
}

/** The repository at one commit, as a zip (codeload). Paths inside start with "<repo>-<sha>/". */
export async function repoZip(fullName: string, commit: string, timeoutMs = 30_000): Promise<JSZip | null> {
  const r = await fetch(`https://codeload.github.com/${fullName}/zip/${commit}`, { headers: { 'User-Agent': 'projx' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 60 * 1024 * 1024) return null;
  return JSZip.loadAsync(buf);
}
