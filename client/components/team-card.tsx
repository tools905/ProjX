'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { useMe } from './me-provider';
import { Modal, errText, useConfirm, useToast } from './ui';

export interface TeamView {
  mode: 'team' | 'individual'; min: number; max: number; locked: boolean; lockAt: string | null; crossSection: boolean;
  team: { id: string; name: string; members: { id: string; name: string; roll: string | null; you: boolean }[]; invites: { id: string; name: string; roll: string | null }[]; short: number; canInvite: boolean } | null;
  invites: { id: string; team: string; from: string; members: string[]; full: boolean }[];
}
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** "Your team" (W-STU-03): invites to answer, create a team, invite classmates, leave. Everything happens on this one card. */
export function TeamCard({ assessmentId, onChange }: { assessmentId: string; onChange?: () => void }) {
  const toast = useToast();
  const { me } = useMe();
  const { confirm, node } = useConfirm();
  const { data: t, setData } = useApi<TeamView>(`/v1/student/assessments/${assessmentId}/team`);
  const [name, setName] = useState(`${me.user.name.split(' ')[0]}’s team`);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  if (!t) return <section className="card hcard" data-testid="team-card-loading" aria-busy="true"><h2>Your team</h2><p className="sub" style={{ margin: 0 }}>Loading your team…</p></section>;
  if (t.mode !== 'team') return null;

  async function run(path: string, method: string, body?: unknown, done?: string) {
    setBusy(true);
    try { setData(await api<TeamView>(path, json(method, body))); if (done) toast(done); onChange?.(); return true; }
    catch (e) { toast(errText(e)); return false; } finally { setBusy(false); }
  }
  const team = t.team;
  return (
    <section className="card hcard" data-testid="team-card">
      <div className="ch"><h2>Your team</h2><span className={`pill ${t.locked ? 'n' : 'b'}`}>{t.locked ? 'Locked' : `Team of ${t.min} to ${t.max}`}</span></div>

      {!team && t.invites.map((i) => (
        <div key={i.id} className="banner" data-testid="invite" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: 1 }}><b>{i.from}</b> invited you to <b>{i.team}</b>{i.members.length ? ` (${i.members.join(', ')})` : ''}.</span>
          <button className="btn" disabled={busy} onClick={() => run(`/v1/student/invites/${i.id}/decline`, 'POST', undefined, 'Invite declined')}>Decline</button>
          <button className="btn p" disabled={busy || i.full || t.locked} onClick={() => run(`/v1/student/invites/${i.id}/accept`, 'POST', undefined, `You joined ${i.team}`)}>{i.full ? 'Team is full' : 'Accept and join'}</button>
        </div>
      ))}

      {!team && t.locked && <p style={{ margin: 0 }}>Teams are locked. Your faculty will place you on a team and you’ll get an email.</p>}
      {!team && !t.locked && (
        <form onSubmit={(e) => { e.preventDefault(); run(`/v1/student/assessments/${assessmentId}/team`, 'POST', { name }, 'Team created. Now invite your classmates.'); }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p className="sub" style={{ margin: 0 }}>{t.invites.length ? 'Or start your own team.' : 'Start a team and invite classmates, or wait for someone to invite you.'}</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="in" aria-label="Team name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            <button className={`btn ${t.invites.length ? '' : 'p'}`} disabled={busy || name.trim().length < 2}>Create team</button>
          </div>
        </form>
      )}

      {team && (
        <>
          <b data-testid="team-name">{team.name}</b>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {team.members.map((m) => (
              <div key={m.id} className="lrow" data-testid="member" style={{ padding: '6px 0' }}><span style={{ flex: 1 }}>{m.name}{m.roll && <span className="ms mono"> {m.roll}</span>}</span><span className="pill g">{m.you ? 'You' : 'Joined'}</span></div>
            ))}
            {team.invites.map((i) => (
              <div key={i.id} className="lrow" data-testid="pending-invite" style={{ padding: '6px 0' }}><span style={{ flex: 1 }}>{i.name}{i.roll && <span className="ms mono"> {i.roll}</span>}</span><span className="pill a">Invited</span>
                {!t.locked && <button className="abtn icon" aria-label={`Cancel invite to ${i.name}`} disabled={busy} onClick={() => run(`/v1/student/teams/${team.id}/invites/${i.id}`, 'DELETE', undefined, 'Invite cancelled')}>✕</button>}</div>
            ))}
          </div>
          {team.short > 0 && <p className="ms t-r" style={{ margin: 0 }}>Your team needs {team.short} more member{team.short > 1 ? 's' : ''}.</p>}
          {!t.locked && (
            <div className="ch">
              <button className="btn" disabled={busy || !team.canInvite} onClick={() => setPicker(true)}>{team.canInvite ? '+ Invite a classmate' : 'Team is full'}</button>
              <button className="lnk" style={{ background: 'none', border: 0 }} disabled={busy} onClick={async () => {
                if (await confirm(team.members.length === 1 ? 'You are the only member, so the team will be removed.' : 'Your teammates will be told. Any part you claimed goes back to unclaimed.', 'Leave team', true))
                  run(`/v1/student/teams/${team.id}/leave`, 'POST', undefined, 'You left the team');
              }}>Leave team</button>
            </div>
          )}
        </>
      )}
      <p className="ms" style={{ margin: 0 }}>{t.locked ? 'Only your faculty can change teams now.' : t.lockAt ? `Teams lock ${when(t.lockAt)}. After that, only your faculty can change them.` : ''}</p>
      {picker && team && <Picker assessmentId={assessmentId} crossSection={t.crossSection} onClose={() => setPicker(false)}
        onInvite={(id, who) => run(`/v1/student/teams/${team.id}/invites`, 'POST', { userId: id }, `Invite sent to ${who}`).then((ok) => { if (ok) setPicker(false); })} />}
      {node}
    </section>
  );
}

function Picker({ assessmentId, crossSection, onClose, onInvite }: { assessmentId: string; crossSection: boolean; onClose: () => void; onInvite: (id: string, name: string) => void }) {
  const { data } = useApi<{ items: { id: string; name: string; roll: string | null; section: string; invited: boolean }[] }>(`/v1/student/assessments/${assessmentId}/classmates`);
  const [q, setQ] = useState('');
  const list = (data?.items ?? []).filter((c) => `${c.name} ${c.roll ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal title="Invite a classmate" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}>{crossSection ? 'Classmates from any section of this assessment' : 'Classmates from your section'} who are not on a team yet.</p>
      <input className="in" aria-label="Search classmates" placeholder="Search by name or roll number" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <div style={{ maxHeight: 320, overflowY: 'auto', marginTop: 8 }}>
        {!data && <p className="sub">Loading…</p>}
        {data && !list.length && <p className="sub">No one matches. They may already be on a team.</p>}
        {list.slice(0, 50).map((c) => (
          <div key={c.id} className="lrow" data-testid="classmate" style={{ padding: '6px 0' }}>
            <span style={{ flex: 1 }}>{c.name} <span className="ms mono">{c.roll}</span>{crossSection && <span className="ms"> · {c.section}</span>}</span>
            <button className="abtn" disabled={c.invited} onClick={() => onInvite(c.id, c.name)}>{c.invited ? 'Invited' : 'Invite'}</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
