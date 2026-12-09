import { expect, type Page } from '@playwright/test';
export const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export const D = '@demo.projx.in';

/**
 * Signs in through the real login page: email → "Send code" → type the code → Verify.
 * The browser is never allowed to ask Supabase to email a code; demo accounts use the fixed demo code.
 */
export async function signIn(page: Page, local: string) {
  const email = local + D;
  await page.route('**/auth/v1/otp**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto('/login');
  await page.getByLabel('University email').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  // Demo accounts go straight to "Enter the demo code"; everyone else gets "Check your email".
  await expect(page.getByRole('heading', { name: /^(Check your email|Enter the demo code)$/ })).toBeVisible();
  // Demo accounts sign in with the fixed demo code shown on the page (DEMO_OTP); others get a code from Supabase's admin API.
  const demo = await (await fetch(`${API}/v1/auth/demo`)).json() as { enabled: boolean; code: string | null; domains: string[] };
  const code = demo.enabled && demo.domains.includes(D.slice(1)) ? demo.code! : await otpFor(local);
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

// ---------- fast sessions for M1+ tests (no email, no rate limit) ----------
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
loadEnv({ path: `${__dirname}/../../server/.env.local` });
const SB_URL = process.env.SUPABASE_URL!;
const ref = new URL(SB_URL).hostname.split('.')[0];
const tokens = new Map<string, unknown>();

/** A fresh 6-digit sign-in code for `local`, from Supabase's admin API (no email is sent). */
export async function otpFor(local: string) {
  const admin = createClient(SB_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: local + D });
  if (error) throw error;
  return data.properties.email_otp;
}

/** Signs `local` in through Supabase's admin API (generateLink → verifyOtp) and returns the session. */
export async function sessionFor(local: string) {
  if (tokens.has(local)) return tokens.get(local) as { access_token: string };
  const admin = createClient(SB_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const anon = createClient(SB_URL, process.env.SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const email = local + D;
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error) throw error;
  const v = await anon.auth.verifyOtp({ email, token: data.properties.email_otp, type: 'email' });
  if (v.error || !v.data.session) throw v.error ?? new Error('no session');
  tokens.set(local, v.data.session);
  return v.data.session;
}

/** A page signed in as `local` via the session cookie that @supabase/ssr reads. */
export async function loggedIn(browser: Browser, local: string, path = '/') {
  const session = await sessionFor(local);
  const value = 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
  const name = `sb-${ref}-auth-token`;
  const chunks = value.match(/.{1,3180}/g)!;
  const ctx = await browser.newContext();
  await ctx.addCookies(chunks.map((c, i) => ({ name: chunks.length > 1 ? `${name}.${i}` : name, value: c, domain: 'localhost', path: '/', sameSite: 'Lax' as const })));
  const page = await ctx.newPage();
  await page.goto(path);
  return page;
}

/** Sets the active role server-side before opening pages (for dual-role users like Prof. R. Menon). */
export async function useRole(local: string, role: 'faculty' | 'programme_admin' | 'student') {
  const s = await sessionFor(local);
  const r = await fetch(`${API}/v1/me/active-role`, { method: 'POST', headers: { Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) });
  if (!r.ok) throw new Error(`role switch failed: ${r.status}`);
}

/**
 * Codes of the courses `local` teaches, from the API. Tests that check "faculty see only their own courses" compare
 * against this rather than a fixed count, because the shared dev database gains courses over time (8 Dec 2026).
 */
export async function myCourseCodes(local: string): Promise<string[]> {
  const s = await sessionFor(local);
  const r = await fetch(`${API}/v1/faculty/courses`, { headers: { Authorization: `Bearer ${s.access_token}` } });
  if (!r.ok) throw new Error(`GET /v1/faculty/courses → ${r.status}`);
  return ((await r.json()) as { items: { code: string }[] }).items.map((c) => c.code);
}
