'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { json } from '@/lib/hooks';
import { Icon } from './icons';

interface N { id: string; kind: string; title: string; body: string; url: string | null; read: boolean; at: string }

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 6e4);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** The bell: unread count, latest 30, click to open. Polls every 30 s. */
export function Bell({ open, onToggle, onClose }: { open: boolean; onToggle: () => void; onClose: () => void }) {
  const router = useRouter();
  const [data, setData] = useState<{ unread: number; items: N[] } | null>(null);
  const load = useCallback(() => api<{ unread: number; items: N[] }>('/v1/notifications').then(setData).catch(() => undefined), []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (open) load(); }, [open, load]);
  const go = async (n: N) => {
    onClose();
    if (!n.read) api('/v1/notifications/read', json('POST', { ids: [n.id] })).then(load).catch(() => undefined);
    if (n.url) router.push(n.url);
  };
  const readAll = async () => { await api('/v1/notifications/read', json('POST', {})).catch(() => undefined); load(); };
  const unread = data?.unread ?? 0;
  return (
    <span className="popwrap">
      <button className="ib" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} onClick={onToggle} data-testid="bell">
        <Icon n="bell" />{unread > 0 && <span className="cnt">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="menu wide nlist" role="dialog" aria-label="Notifications" style={{ right: 16, top: 56 }}>
          <div className="mh" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b>Notifications</b>{unread > 0 && <button className="linkbtn" onClick={readAll}>Mark all read</button>}
          </div>
          {!data?.items.length && <p className="sub" style={{ padding: '4px 12px 10px', margin: 0 }}>You are all caught up.</p>}
          {data?.items.map((n) => (
            <button key={n.id} className={`nitem ${n.read ? '' : 'new'}`} onClick={() => go(n)} data-testid="notification">
              <span className="ndot" aria-hidden />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
                <b>{n.title}</b>{n.body && <span className="ms">{n.body}</span>}<small className="ms">{ago(n.at)}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
