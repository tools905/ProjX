'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { useMe } from './me-provider';
import { errText, useConfirm, useToast } from './ui';

export interface TeamView {
  mode: 'team' | 'individual'; min: number; max: number; locked: boolean; lockAt: string | null; crossSection: boolean;
  team: { id: string; name: string; members: { id: string; name: string; roll: string | null; you: boolean }[]; invites: { id: string; name: string; roll: string | null }[]; short: number; canInvite: boolean } | null;
  invites: { id: string; team: string; from: string; members: string[]; full: boolean }[];
}
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * "Your team" (W-STU-03), simplified 4 Dec 2026: the classmates list is right on the card. Tick classmates, form the
 * team, and they are on it straight away (no invites to accept). Then submit together.
 */
export function TeamCard({ assessmentId, onChange }: { assessmentId: string; onChange?: () => void }) {
  const toast = useToast();
  const { me } = useMe();
  const { confirm, node } = useConfirm();
  const { data: t, setData } = useApi<TeamView>(`/v1/student/assessments/${assessmentId}/team`);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  if (!t) return <section className="card hcard" data-testid="team-card-loading" aria-busy="true"><h2>Your team</h2><p className="sub" style={{ margin: 0 }}>Loading your team…</p></section>;
  if (t.mode !== 'team') return null;

  async function run(path: string, method: string, body?: unknown, done?: string) {
    setBusy(true);
    try { setData(await api<TeamView>(path, json(method, body))); if (done) toast(done); onChange?.(); return true; }
    catch (e) { toast(errText(e)); return false; } finally { setBusy(false); }
  }
  const team = t.team;
  const room = team ? t.max - team.members.length : t.max - 1;
  return (
    <section className="card hcard" data-testid="team-card">
      <div className="ch"><h2>Your team</h2><span className={`pill ${t.locked ? 'n' : 'b'}`}>{t.locked ? 'Locked' : `Up to ${t.max} members`}</span></div>

      {!team && t.locked && <p style={{ margin: 0 }}>Teams are locked. Your faculty will place you on a team and you’ll get an email.</p>}
      {!team && !t.locked && (
        <>
          {t.invites.map((i) => (
            <div key={i.id} className="banner" data-testid="invite" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ flex: 1 }}><b>{i.from}</b> asked you to join <b>{i.team}</b>.</span>
              <button className="btn p" disabled={busy || i.full} onClick={() => run(`/v1/student/invites/${i.id}/accept`, 'POST', undefined, `You joined ${i.team}`)}>{i.full ? 'Team is full' : 'Join'}</button>
            </div>
          ))}
          <label className="lbl" htmlFor="tm-name" style={{ margin: 0 }}>Team name</label>
          <input id="tm-name" className="in" value={name} placeholder={`${me.user.name.split(' ')[0]}’s team`} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <PickList assessmentId={assessmentId} room={room} busy={busy} crossSection={t.crossSection}
            action={(n) => (n ? `Form team with ${n} classmate${n === 1 ? '' : 's'}` : 'Form team on my own')}
            onDone={(ids) => run(`/v1/student/assessments/${assessmentId}/team`, 'POST', { name: name.trim() || `${me.user.name.split(' ')[0]}’s team`, inviteIds: ids }, 'Team formed. You can submit now.')} />
        </>
      )}

      {team && (
        <>
          <b data-testid="team-name">{team.name}</b>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {team.members.map((m) => (
              <div key={m.id} className="lrow" data-testid="member" style={{ padding: '6px 0' }}><span style={{ flex: 1 }}>{m.name}{m.roll && <span className="ms mono"> {m.roll}</span>}</span><span className="pill g">{m.you ? 'You' : 'Member'}</span></div>
            ))}
          </div>
          {!t.locked && adding && room > 0 && <PickList assessmentId={assessmentId} room={room} busy={busy} crossSection={t.crossSection}
            action={(n) => `Add ${n} to the team`} onDone={async (ids) => { for (const id of ids) await run(`/v1/student/teams/${team.id}/invites`, 'POST', { userId: id }); toast('Added to your team'); setAdding(false); }} />}
          {!t.locked && (
            <div className="ch">
              {room > 0 ? <button className="btn" disabled={busy} onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '+ Add classmates'}</button> : <span className="ms">Team is full</span>}
              <button className="lnk" style={{ background: 'none', border: 0 }} disabled={busy} onClick={async () => {
                if (await confirm(team.members.length === 1 ? 'You are the only member, so the team will be removed.' : 'Your teammates will be told. Any part you claimed goes back to unclaimed.', 'Leave team', true))
                  run(`/v1/student/teams/${team.id}/leave`, 'POST', undefined, 'You left the team');
              }}>Leave team</button>
            </div>
          )}
        </>
      )}
      <p className="ms" style={{ margin: 0 }}>{t.locked ? 'Only your faculty can change teams now.' : t.lockAt ? `Teams lock ${when(t.lockAt)}. After that, only your faculty can change them.` : ''}</p>
      {node}
    </section>
  );
}

/** Classmates not on a team yet, with tick boxes (up to `room`). */
function PickList({ assessmentId, room, busy, crossSection, action, onDone }: {
  assessmentId: string; room: number; busy: boolean; crossSection: boolean; action: (n: number) => string; onDone: (ids: string[]) => unknown;
}) {
  const { data } = useApi<{ items: { id: string; name: string; roll: string | null; section: string }[] }>(`/v1/student/assessments/${assessmentId}/classmates`);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<string[]>([]);
  const list = (data?.items ?? []).filter((c) => `${c.name} ${c.roll ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < room ? [...p, id] : p));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="pick-list">
      <div className="ch"><span className="lbl" style={{ margin: 0 }}>Classmates {crossSection ? 'in this assessment' : 'in your batch'}</span><span className="ms mono">{pick.length} / {room} picked</span></div>
      {(data?.items.length ?? 0) > 8 && <input className="in" aria-label="Search classmates" placeholder="Search by name or roll number" value={q} onChange={(e) => setQ(e.target.value)} />}
      <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}>
        {!data && <p className="sub" style={{ padding: 12, margin: 0 }}>Loading your classmates…</p>}
        {data && !list.length && <p className="sub" style={{ padding: 12, margin: 0 }}>{data.items.length ? 'No one matches.' : 'Everyone else is already on a team.'}</p>}
        {list.slice(0, 100).map((c) => {
          const on = pick.includes(c.id); const full = !on && pick.length >= room;
          return (
            <label key={c.id} className="lrow" data-testid="team-pick" style={{ padding: '8px 12px', cursor: full ? 'not-allowed' : 'pointer', opacity: full ? 0.5 : 1, background: on ? 'var(--gTint)' : undefined }}>
              <input type="checkbox" checked={on} disabled={full} onChange={() => toggle(c.id)} />
              <span style={{ flex: 1 }}>{c.name} <span className="ms mono">{c.roll}</span>{crossSection && <span className="ms"> · {c.section}</span>}</span>
            </label>
          );
        })}
      </div>
      <div className="acts" style={{ margin: 0 }}><button className="btn p" disabled={busy} onClick={() => onDone(pick)} data-testid="form-team">{busy ? 'Saving…' : action(pick.length)}</button></div>
    </div>
  );
}
