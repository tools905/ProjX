'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ROLE_HOME, type Me } from '@projx/shared';
import { Icon, Logo } from '@/components/icons';
import { api, ApiFailure, API_URL } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { primeMe } from '@/components/me-provider';

const NOT_REGISTERED = "This email isn't registered with ProjX. Contact your programme office.";

/** Seeded demo users (shown on the login page unless NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS=false). Their emails only go to /outlook. */
const SHOW_DEMO = process.env.NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS !== 'false';
/**
 * University sign-in (Supabase Auth): Google Workspace and/or Microsoft (Azure AD / Entra ID).
 * NEXT_PUBLIC_SSO_PROVIDERS="google,azure" turns them on (the older NEXT_PUBLIC_SSO_PROVIDER=google still works);
 * each provider must also be enabled in Supabase Auth. NEXT_PUBLIC_SSO_DOMAIN limits the account picker to one domain.
 */
const SSO_LIST = (process.env.NEXT_PUBLIC_SSO_PROVIDERS ?? process.env.NEXT_PUBLIC_SSO_PROVIDER ?? '').split(',').map((x) => x.trim()).filter((x): x is 'google' | 'azure' => x === 'google' || x === 'azure');
const SSO = SSO_LIST.includes('google');
const MS = SSO_LIST.includes('azure');
const SSO_DOMAIN = process.env.NEXT_PUBLIC_SSO_DOMAIN ?? '';
const DEMO_ACCOUNTS = [
  { role: 'Programme manager', name: 'Dr. Vikram Nair', email: 'vikram.nair@demo.projx.in' },
  { role: 'Faculty + manager', name: 'Prof. R. Menon', email: 'r.menon@demo.projx.in' },
  { role: 'Faculty', name: 'Prof. Divya Menon', email: 'divya.menon@demo.projx.in' },
  { role: 'Student', name: 'Diya Malhotra', email: 'diya.malhotra@demo.projx.in' },
  { role: 'Student', name: 'Kiran Patel', email: 'kiran.patel@demo.projx.in' },
  { role: 'Student', name: 'Meera Krishnan', email: 'meera.krishnan@demo.projx.in' },
];

function LoginForm() {
  // Asks the API whether demo sign-in is on (and wakes it, if Render has it asleep) while the person types.
  type Demo = { enabled: boolean; code: string | null; domains: string[] };
  const OFF: Demo = { enabled: false, code: null, domains: [] };
  const [demo, setDemo] = useState<Demo>(OFF);
  // Send code and Verify wait for this answer: clicked before it arrived (a sleeping API takes up to ~50 s),
  // a demo address was sent to Supabase's email path and 123456 was then refused (9 Dec 2026).
  const demoInfo = useRef<Promise<Demo> | null>(null);
  useEffect(() => {
    demoInfo.current = fetch(`${API_URL}/v1/auth/demo`).then((r) => r.json() as Promise<Demo>).then((d) => { setDemo(d); return d; }).catch(() => OFF);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const isDemoIn = (d: Demo, addr: string) => d.enabled && d.domains.includes(addr.split('@')[1]?.toLowerCase() ?? '');
  const isDemo = (addr: string) => isDemoIn(demo, addr);
  /** The demo settings once known (waits up to 60 s for a sleeping API). */
  const demoNow = async (): Promise<Demo> => (demo.enabled || !demoInfo.current ? demo : Promise.race([demoInfo.current, new Promise<Demo>((r) => setTimeout(() => r(OFF), 60_000))]));
  const demoFor = async (addr: string) => isDemoIn(await demoNow(), addr);
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Back from Google: supabase-js exchanges the ?code= in the URL for a session, then ProjX checks the email.
  const sso = useSearchParams().get('sso');
  useEffect(() => {
    if (!sso) return;
    setBusy(true);
    const t = setTimeout(async () => {
      const { data } = await supabase().auth.getSession();
      if (data.session) await afterSignIn(); else { setBusy(false); setErr('Sign-in didn’t finish. Try again, or use a one-time code.'); }
    }, 400);
    return () => clearTimeout(t);
  }, [sso]); // eslint-disable-line react-hooks/exhaustive-deps
  async function google() {
    setErr(''); setBusy(true);
    const back = `${window.location.origin}/login?sso=1${next ? `&next=${encodeURIComponent(next)}` : ''}`;
    const { error } = await supabase().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back, queryParams: { prompt: 'select_account', ...(SSO_DOMAIN ? { hd: SSO_DOMAIN } : {}) } } });
    if (error) { setBusy(false); setErr(/not enabled|provider/i.test(error.message) ? 'Google sign-in is not set up yet. Use a one-time code.' : error.message); }
  }
  async function microsoft() {
    setErr(''); setBusy(true);
    const back = `${window.location.origin}/login?sso=1${next ? `&next=${encodeURIComponent(next)}` : ''}`;
    const { error } = await supabase().auth.signInWithOAuth({ provider: 'azure', options: { redirectTo: back, scopes: 'email', queryParams: { prompt: 'select_account', ...(SSO_DOMAIN ? { domain_hint: SSO_DOMAIN } : {}) } } });
    if (error) { setBusy(false); setErr(/not enabled|provider/i.test(error.message) ? 'Microsoft sign-in is not set up yet. Use a one-time code.' : error.message); }
  }
  async function sendCode(e?: React.FormEvent, account?: string) {
    e?.preventDefault();
    const addr = (account ?? email).trim().toLowerCase();
    if (account) setEmail(account);
    setErr('');
    setBusy(true);
    const d = await demoNow();
    const demoAddr = isDemoIn(d, addr);
    setBusy(false);
    // Demo accounts use the fixed demo code: no email is sent.
    if (demoAddr) {
      // Still say at once when the demo address has no account, as for real addresses.
      setBusy(true);
      const known = await api<{ registered: boolean }>('/v1/auth/demo/check', { method: 'POST', body: JSON.stringify({ email: addr }) }).then((r) => r.registered).catch(() => true); // unreachable: let Verify report it
      setBusy(false);
      if (!known) { setErr(NOT_REGISTERED); return; }
      setCode(account ? (d.code ?? '') : ''); setStep('code'); return;
    }
    setBusy(true);
    const { error } = await supabase().auth.signInWithOtp({ email: addr, options: { shouldCreateUser: false } });
    setBusy(false);
    if (error) {
      // Supabase answers "Signups not allowed for otp" for unknown emails when shouldCreateUser=false.
      const unknown = /signup|not allowed|not found/i.test(error.message);
      setErr(unknown ? NOT_REGISTERED : error.status === 429 ? 'Too many codes requested. Wait a minute and try again.' : error.message);
      return;
    }
    setStep('code');
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setBusy(true);
    const addr = email.trim().toLowerCase();
    let token = code;
    if (await demoFor(addr)) {
      // The API checks the demo code and returns a one-time sign-in token for the demo user.
      try { token = (await api<{ token: string }>('/v1/auth/demo', { method: 'POST', body: JSON.stringify({ email: addr, code }) })).token; }
      catch (e) { setBusy(false); setErr(e instanceof ApiFailure ? e.body.message : 'ProjX is not reachable right now. Try again in a minute.'); return; }
    }
    const { error } = await supabase().auth.verifyOtp({ email: addr, token, type: 'email' });
    if (error) { setBusy(false); setErr('That code is wrong or has expired. Check the latest email, or ask for a new code.'); return; }
    await afterSignIn();
  }

  /** Signed in with Supabase (code or SSO): ProjX must know this email, then go to the role's home. */
  async function afterSignIn() {
    try {
      const me = await api<Me>('/v1/me');
      primeMe(me);
      router.replace(next && next.startsWith('/') ? next : ROLE_HOME[me.activeRole]);
    } catch (e) {
      setBusy(false);
      await supabase().auth.signOut();
      setErr(e instanceof ApiFailure && e.body.code === 'NOT_ENROLLED' ? NOT_REGISTERED : 'ProjX is not reachable right now. Try again in a minute.');
    }
  }

  return (
    <div style={{ width: '100%', maxWidth: 400 }}>
      {step === 'email' ? (
        <>
          <h1>Sign in to ProjX</h1>
          <p className="sub">Use your university email. We will send a one-time code.</p>
          <button className="btn p lg" style={{ width: '100%', marginTop: 22 }} disabled={!SSO || busy} onClick={google} data-testid="sso-google" title={SSO ? 'Sign in with your university Google account' : 'University sign-in is not set up yet'}>
            <Icon n="lock" />{SSO ? 'Sign in with university Google' : 'Sign in with university SSO'}
          </button>
          {MS && <button className="btn lg" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={microsoft} data-testid="sso-microsoft" title="Sign in with your university Microsoft account">
            <Icon n="lock" />Sign in with university Microsoft
          </button>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--ink3)', fontSize: 13, marginTop: 16 }}>
            <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />or use a one-time code<span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
          </div>
          {err && <div className="banner warn" role="alert" style={{ marginTop: 14 }}><span>{err}</span></div>}
          <form onSubmit={sendCode} style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 16 }}>
            <div><label className="lbl" htmlFor="em">University email</label>
              <input id="em" className="in" type="email" required placeholder="diya.malhotra@demo.projx.in" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
            <button className="btn lg" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
          </form>
          <p className="sub">Invite-only. Your university sets up your access.</p>
          <p className="sub" style={{ fontSize: 13 }}>Testing? Codes arrive in the <a className="lnk" href="/outlook" target="_blank">dev mailbox</a>.</p>
          {SHOW_DEMO && (
            <section className="card" style={{ marginTop: 6, background: 'var(--s2)' }} data-testid="demo-accounts">
              <b>Demo accounts</b>
              <p className="ms" style={{ margin: '4px 0 10px' }}>{demo.enabled && demo.code
                ? <>Every demo account signs in with the code <b className="mono" style={{ fontSize: 15, color: 'var(--ink)' }} data-testid="demo-code-hint">{demo.code}</b>. Click an account, then Verify.</>
                : <>Click one to send its code, then copy the code from the <a className="lnk" href="/outlook" target="_blank">dev mailbox</a>.</>} Demo emails are never really sent.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {DEMO_ACCOUNTS.map((d) => (
                  <button key={d.email} type="button" className="lrow" disabled={busy} onClick={() => sendCode(undefined, d.email)}
                    style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', padding: '8px 0', textAlign: 'left', cursor: 'pointer', color: 'inherit', display: 'flex', gap: 8 }}>
                    <span style={{ flex: 1 }}><b>{d.name}</b><div className="ms mono">{d.email}</div></span><span className="pill n">{d.role}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          <h1>{isDemo(email) ? 'Enter the demo code' : 'Check your email'}</h1>
          <p className="sub">{isDemo(email) ? <>{email} is a demo account. Every demo account uses the code <b className="mono" data-testid="demo-code">{demo.code}</b>.</> : <>We sent a 6-digit code to {email}.</>}</p>
          {err && <div className="banner warn" role="alert" style={{ marginTop: 14 }}><span>{err}</span></div>}
          <form onSubmit={verify} style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 22 }}>
            <div><label className="lbl" htmlFor="cd">One-time code</label>
              <input id="cd" className="in mono" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" required placeholder="000000" autoComplete="one-time-code"
                style={{ letterSpacing: '.4em', fontSize: 20 }} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></div>
            <button className="btn p lg" type="submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify'}</button>
            <button className="btn" type="button" onClick={() => { setStep('email'); setCode(''); setErr(''); }}>Use a different email</button>
          </form>
        </>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,440px),1fr))' }}>
      <section style={{ background: 'var(--card)', borderRight: '1px solid var(--line)', padding: 'clamp(28px,5vw,64px)', display: 'flex', flexDirection: 'column', gap: 32 }}>
        <div className="logo" style={{ color: 'var(--ink)' }}><Logo />ProjX <span className="pill n" style={{ marginLeft: 4 }}>Assessment Studio</span></div>
        <div>
          <h1 style={{ fontSize: 'clamp(26px,3vw,34px)', lineHeight: 1.1 }}>Marks you can understand.</h1>
          <p style={{ color: 'var(--ink2)', fontSize: 15, maxWidth: 520 }}>AI marks each project, and every mark comes with a reason.</p>
        </div>
        <div className="card" style={{ maxWidth: 460 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'start' }}>
            <div><b>Smart irrigation system</b><div className="sub mono">CS4101 · Team of 3</div></div><span className="pill g">Graded 9.0</span>
          </div>
          <div className="trail" style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 16 }}>
            <div><i /><p style={{ margin: 0 }}><b>Submitted</b><span className="mono">12 Mar · hash a3f9…c21</span></p></div>
            <div><i /><p style={{ margin: 0 }}><b>Marked against the faculty’s standard, with quotes</b><span>AI · 13 Mar</span></p></div>
            <div><i /><p style={{ margin: 0 }}><b>Copying check: no matches</b><span>Automatic</span></p></div>
            <div><i className="o" /><p style={{ margin: 0 }}><b>Published by Prof. R. Menon</b><span>16 Mar</span></p></div>
          </div>
        </div>
      </section>
      <section style={{ display: 'grid', placeItems: 'center', padding: 'clamp(24px,5vw,64px)' }}>
        <Suspense><LoginForm /></Suspense>
      </section>
    </div>
  );
}
