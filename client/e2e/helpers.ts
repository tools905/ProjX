import { expect, type Page } from '@playwright/test';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export const D = '@demo.projx.in';

/** Signs in through the real flow: request code → read it from the dev outbox → verify. */
export async function signIn(page: Page, local: string) {
  const email = local + D;
  await page.goto('/login');
  const since = Date.now();
  await page.getByLabel('University email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  let code = '';
  await expect.poll(async () => {
    const r = await page.request.get(`${API}/v1/dev/outbox?to=${encodeURIComponent(email)}`);
    const m = (await r.json()).items.find((x: { createdAt: string }) => new Date(x.createdAt).getTime() > since - 5000);
    code = m?.subject.match(/(\d{6})/)?.[1] ?? '';
    return code;
  }, { timeout: 20_000 }).not.toBe('');
  await page.getByLabel('One-time code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
}

import type { Browser, BrowserContext } from '@playwright/test';
const sessions = new Map<string, Awaited<ReturnType<BrowserContext['storageState']>>>();
/**
 * A page signed in as `local`. Each user signs in through the real code flow
 * once per run; later tests reuse the session (Supabase allows one code per
 * email per 60 s).
 */
export async function pageAs(browser: Browser, local: string) {
  const state = sessions.get(local);
  const ctx = await browser.newContext(state ? { storageState: state } : {});
  const page = await ctx.newPage();
  if (!state) {
    await signIn(page, local);
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    sessions.set(local, await ctx.storageState());
  } else await page.goto('/');
  await page.waitForURL((u) => u.pathname !== '/');
  return page;
}

/** Reads the Supabase access token from the (possibly chunked, base64-) auth cookie. */
export async function accessToken(page: Page): Promise<string> {
  const cookies = (await page.context().cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name));
  cookies.sort((a, b) => Number(a.name.split('.').pop()) - Number(b.name.split('.').pop()));
  let raw = cookies.map((c) => decodeURIComponent(c.value)).join('');
  if (raw.startsWith('base64-')) raw = Buffer.from(raw.slice(7), 'base64url').toString('utf8');
  return JSON.parse(raw).access_token;
}
