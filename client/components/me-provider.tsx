'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { can as canDo, ROLE_HOME, type Action, type Me, type Role } from '@projx/shared';
import { api, ApiFailure } from '@/lib/api';
import { supabase } from '@/lib/supabase';

interface Ctx { me: Me; can: (a: Action) => boolean; switchRole: (r: Role) => Promise<void>; signOut: () => Promise<void> }
const MeCtx = createContext<Ctx | null>(null);
/** Set by the login page with the /v1/me it just loaded, so the app opens without a second "Loading…" wait. */
let primed: Me | null = null;
export const primeMe = (m: Me) => { primed = m; };
export const useMe = () => { const c = useContext(MeCtx); if (!c) throw new Error('useMe outside MeProvider'); return c; };

/** Loads /v1/me once; shows a wake-up banner if the API is cold-starting (Render free plan). */
export function MeProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(() => { const m = primed; primed = null; return m; });
  const [slow, setSlow] = useState(false);
  const [fail, setFail] = useState('');

  const load = useCallback(async () => {
    setFail('');
    const t = setTimeout(() => setSlow(true), 3000);
    try { setMe(await api<Me>('/v1/me')); }
    catch (e) {
      if (e instanceof ApiFailure && (e.status === 401 || e.body.code === 'NOT_ENROLLED')) { await supabase().auth.signOut(); router.replace('/login'); return; }
      setFail('ProjX is not reachable right now.');
    } finally { clearTimeout(t); setSlow(false); }
  }, [router]);
  useEffect(() => { if (!me) load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchRole = useCallback(async (role: Role) => {
    const r = await api<{ activeRole: Role; home: string }>('/v1/me/active-role', { method: 'POST', body: JSON.stringify({ role }) });
    setMe((m) => (m ? { ...m, activeRole: r.activeRole } : m));
    router.push(r.home);
  }, [router]);

  const signOut = useCallback(async () => { await supabase().auth.signOut(); router.replace('/login'); }, [router]);

  if (!me) return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
      {fail ? <div className="card" role="alert"><b>{fail}</b><p className="sub">Check your connection and try again.</p><button className="btn p" style={{ marginTop: 12 }} onClick={load}>Try again</button></div>
        : slow ? <div className="banner" role="status"><span>Waking up ProjX… this can take up to a minute after a quiet spell.</span></div>
        : <span className="sub" role="status">Loading…</span>}
    </div>
  );
  return <MeCtx.Provider value={{ me, can: (a) => canDo(me.activeRole, a), switchRole, signOut }}>{children}</MeCtx.Provider>;
}

export const homeOf = (r: Role) => ROLE_HOME[r];
