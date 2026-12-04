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
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [maker, setMaker] = useState(false);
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
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <p className="sub" style={{ margin: 0, flex: 1 }}>{t.invites.length ? 'Or start your own team.' : 'Start a team and pick classmates from your batch, or wait for someone to invite you.'}</p>
          <button className={`btn ${t.invites.length ? '' : 'p'}`} disabled={busy} onClick={() => setMaker(true)} data-testid="create-team">Create team</button>
        </div>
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
      {maker && <CreateTeam assessmentId={assessmentId} min={t.min} max={t.max} crossSection={t.crossSection} defaultName={`${me.user.name.split(' ')[0]}’s team`} onClose={() => setMaker(false)}
        onCreate={(name, ids) => run(`/v1/student/assessments/${assessmentId}/team`, 'POST', { name, inviteIds: ids }, ids.length ? `Team created. ${ids.length} invite${ids.length > 1 ? 's' : ''} sent.` : 'Team created.').then((ok) => { if (ok) setMaker(false); })} />}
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

/** One dialog to start a team: name it, tick classmates from the batch, create. Picked classmates get an invite and join when they accept. */
function CreateTeam({ assessmentId, min, max, crossSection, defaultName, onClose, onCreate }: {
  assessmentId: string; min: number; max: number; crossSection: boolean; defaultName: string; onClose: () => void; onCreate: (name: string, ids: string[]) => Promise<unknown>;
}) {
  const { data } = useApi<{ items: { id: string; name: string; roll: string | null; section: string }[] }>(`/v1/student/assessments/${assessmentId}/classmates`);
  const [name, setName] = useState(defaultName);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const room = max - 1;
  const list = (data?.items ?? []).filter((c) => `${c.name} ${c.roll ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const byId = new Map((data?.items ?? []).map((c) => [c.id, c]));
  const toggle = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < room ? [...p, id] : p));
  const need = Math.max(0, min - 1 - pick.length);
  return (
    <Modal title="Create your team" onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onCreate(name.trim(), pick); setBusy(false); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="create-team-dialog">
        <label className="lbl" htmlFor="tm-name">Team name</label>
        <input id="tm-name" className="in" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required minLength={2} />
        <div className="ch"><span className="lbl" style={{ margin: 0 }}>Pick teammates {crossSection ? 'from this assessment' : 'from your batch'}</span><span className="ms mono">{pick.length} / {room}</span></div>
        {pick.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {pick.map((id) => <button type="button" key={id} className="pill g" style={{ border: 0, cursor: 'pointer' }} onClick={() => toggle(id)} aria-label={`Remove ${byId.get(id)?.name}`}>{byId.get(id)?.name} ✕</button>)}
          </div>
        )}
        <input className="in" aria-label="Search classmates" placeholder="Search by name or roll number" value={q} onChange={(e) => setQ(e.target.value)} />
        <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}>
          {!data && <p className="sub" style={{ padding: 12, margin: 0 }}>Loading your batch…</p>}
          {data && !list.length && <p className="sub" style={{ padding: 12, margin: 0 }}>{data.items.length ? 'No one matches.' : 'Everyone in your batch is already on a team.'}</p>}
          {list.slice(0, 80).map((c) => {
            const on = pick.includes(c.id); const full = !on && pick.length >= room;
            return (
              <label key={c.id} className="lrow" data-testid="team-pick" style={{ padding: '8px 12px', cursor: full ? 'not-allowed' : 'pointer', opacity: full ? 0.5 : 1, background: on ? 'var(--gTint)' : undefined }}>
                <input type="checkbox" checked={on} disabled={full} onChange={() => toggle(c.id)} />
                <span style={{ flex: 1 }}>{c.name} <span className="ms mono">{c.roll}</span>{crossSection && <span className="ms"> · {c.section}</span>}</span>
              </label>
            );
          })}
        </div>
        <p className="ms" style={{ margin: 0 }}>{need ? `Teams need ${min} to ${max} members. Pick ${need} more, or add them later.` : `They’ll get an invite and join when they accept.`}</p>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn p" disabled={busy || name.trim().length < 2}>{busy ? 'Creating…' : pick.length ? `Create team & invite ${pick.length}` : 'Create team'}</button></div>
      </form>
    </Modal>
  );
}
