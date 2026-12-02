'use client';
import { useCallback, useEffect, useState } from 'react';
import type { OutboxMail } from '@projx/shared';
import { Icon, Logo } from '@/components/icons';
import { ThemeToggle } from '@/components/theme';
import { API_URL } from '@/lib/api';

/** Dev mailbox: every email ProjX "sends" in the MVP lands here (decision 2 Dec 2026). */
export default function Outlook() {
  const [items, setItems] = useState<OutboxMail[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/v1/dev/outbox${q ? `?to=${encodeURIComponent(q)}` : ''}`);
      if (res.status === 404) { setErr('The dev mailbox is turned off on this environment.'); return; }
      const body = await res.json();
      setItems(body.items); setErr('');
    } catch { setErr('ProjX API is not reachable. Is it running on ' + API_URL + '?'); }
  }, [q]);

  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);
  const mail = items?.find((m) => m.id === sel) ?? items?.[0];

  return (
    <div style={{ minHeight: '100vh' }}>
      <div className="bar60">
        <div className="logo" style={{ color: 'var(--ink)' }}><Logo />ProjX <span className="pill n">Dev mailbox</span></div>
        <div className="tr"><span className="ms" style={{ fontSize: 13, color: 'var(--ink3)' }}>Refreshes every 3 s · not shown in production</span><ThemeToggle /></div>
      </div>
      <main className="wrap">
        <div className="head"><div><h1>Outlook</h1><p className="sub">Every email ProjX would send. Use it to grab sign-in codes while testing.</p></div>
          <label className="sbox"><Icon n="mail" /><input aria-label="Filter by recipient" placeholder="Filter by recipient" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        {items && items.length === 0 && <div className="card"><b>No emails yet</b><p className="sub">Request a sign-in code on the login page and it will appear here.</p></div>}
        {items && items.length > 0 && (
          <div className="split">
            <div className="card" style={{ padding: 0 }} role="list" aria-label="Emails">
              {items.map((m) => (
                <button key={m.id} role="listitem" className="lrow" onClick={() => setSel(m.id)} data-testid="mail-row"
                  style={{ width: '100%', background: mail?.id === m.id ? 'var(--s2)' : 'transparent', border: 0, textAlign: 'left', flexDirection: 'column', alignItems: 'flex-start', gap: 2, cursor: 'pointer' }}>
                  <b style={{ fontSize: 14 }}>{m.subject}</b>
                  <small style={{ color: 'var(--ink3)' }}>To {m.to} · {new Date(m.createdAt).toLocaleString()}</small>
                </button>
              ))}
            </div>
            {mail && (
              <article className="card" aria-label="Email">
                <span className="pill n">{mail.kind}</span>
                <h2 style={{ marginTop: 10 }}>{mail.subject}</h2>
                <p className="sub">To {mail.to} · {new Date(mail.createdAt).toLocaleString()}</p>
                <div style={{ borderTop: '1px solid var(--line)', marginTop: 14, paddingTop: 14 }} dangerouslySetInnerHTML={{ __html: mail.html }} />
              </article>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
