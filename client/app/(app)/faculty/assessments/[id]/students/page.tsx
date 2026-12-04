'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use, useMemo, useState } from 'react';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, errText, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';

type Status = 'no_team' | 'not_started' | 'in_progress' | 'submitted' | 'late' | 'needs_update' | 'failed';
interface Row { id: string; name: string; roll: string | null; section: string; team: string | null; status: Status; label: string; submittedAt: string | null; receipt: string | null; lateDays: number; note: string | null; lastNudgedAt: string | null; canNudge: boolean }
interface Tracker { id: string; title: string; mode: 'team' | 'individual'; status: string; dueAt: string; course: string; autoNudges: boolean; kpis: { students: number; submitted: number; late: number; notSubmitted: number; stuck: number }; rows: Row[] }
interface Teams {
  locked: boolean; lockAt: string | null; min: number; max: number; crossSection: boolean;
  teams: { id: string; name: string; submitted: boolean; members: { id: string; name: string; roll: string | null; section: string }[]; parts: { id: string; name: string; owner: string | null }[];
    disputes: { id: string; part: string; owner: string; ownerId: string | null; by: string; reason: string | null }[] }[];
  unassigned: { id: string; name: string; roll: string | null; section: string }[];
}
const PILL: Record<Status, string> = { no_team: 'r', not_started: 'n', in_progress: 'b', submitted: 'g', late: 'a', needs_update: 'a', failed: 'r' };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const WAITING: Status[] = ['no_team', 'not_started', 'in_progress'];

/** One page per assessment for faculty: who has submitted (tracker + nudges) and, for team work, the teams. */
export default function StudentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="faculty"><Suspense fallback={<Loading />}><Page id={id} /></Suspense></RoleGate>;
}

function Page({ id }: { id: string }) {
  const router = useRouter();
  const tab = useSearchParams().get('tab') === 'teams' ? 'teams' : 'tracker';
  const tracker = useApi<Tracker>(`/v1/assessments/${id}/tracker`);
  const t = tracker.data;
  if (tracker.loading && !t) return <main className="wrap"><Loading /></main>;
  if (tracker.error || !t) return <main className="wrap"><ErrorCard error={tracker.error} retry={tracker.reload} /></main>;
  return (
    <main className="wrap">
      <Link className="back" href="/faculty/assessments">← Assessments</Link>
      <div className="head"><div><h1>{t.title}</h1><p className="sub">{t.course} · due {when(t.dueAt)} · {t.mode === 'team' ? 'Team work' : 'Individual'}</p></div>
        <Link className="btn" href={`/faculty/assessments/${id}`}>Edit assessment</Link></div>
      {t.mode === 'team' && (
        <div className="tabs tabs2" role="tablist">
          {(['tracker', 'teams'] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => router.replace(`?tab=${k}`)}>{k === 'tracker' ? 'Submissions' : 'Teams'}</button>)}
        </div>
      )}
      {tab === 'teams' && t.mode === 'team' ? <TeamsTab id={id} onChange={tracker.reload} /> : <TrackerTab t={t} reload={tracker.reload} setData={tracker.setData} />}
    </main>
  );
}

// ---------------- Submissions (F-SUB-07) ----------------
function TrackerTab({ t, reload, setData }: { t: Tracker; reload: () => void; setData: (d: Tracker) => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [show, setShow] = useState<'all' | 'waiting' | 'done' | 'attention'>('all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => t.rows.filter((r) =>
    (show === 'all' || (show === 'waiting' && WAITING.includes(r.status)) || (show === 'done' && ['submitted', 'late'].includes(r.status)) || (show === 'attention' && ['failed', 'needs_update', 'no_team'].includes(r.status)))
    && `${r.name} ${r.roll ?? ''} ${r.team ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())), [t.rows, show, q]);
  const nudgeable = t.rows.filter((r) => r.canNudge);
  async function nudge(ids: string[]) {
    try { const r = await api<{ sent: number; skipped: number }>(`/v1/assessments/${t.id}/nudges`, json('POST', { userIds: ids })); toast(`Nudge sent to ${r.sent} student${r.sent === 1 ? '' : 's'}${r.skipped ? ` (${r.skipped} nudged in the last 12 h)` : ''}`); reload(); }
    catch (e) { toast(errText(e)); }
  }
  async function toggle(on: boolean) {
    setData({ ...t, autoNudges: on });
    try { await api(`/v1/assessments/${t.id}`, json('PATCH', { autoNudges: on })); toast(on ? 'Automatic nudges on' : 'Automatic nudges off'); } catch (e) { toast(errText(e)); reload(); }
  }
  return (
    <>
      <div className="grid g4" data-testid="kpis">
        <div className="card stat"><b>{t.kpis.submitted}<span className="ms"> / {t.kpis.students}</span></b><span>Submitted</span></div>
        <div className="card stat"><b>{t.kpis.notSubmitted}</b><span>Not submitted yet</span></div>
        <div className="card stat"><b>{t.kpis.late}</b><span>Submitted late</span></div>
        <div className="card stat"><b className={t.kpis.stuck ? 't-r' : ''}>{t.kpis.stuck}</b><span>Processing failed</span></div>
      </div>
      <section className="card hcard">
        <label className="tog"><input type="checkbox" aria-label="Automatic nudges" checked={t.autoNudges} onChange={(e) => toggle(e.target.checked)} /><span /><b>Automatic nudges</b></label>
        <p className="ms" style={{ margin: 0 }}>When on, ProjX emails students 48 hours before the deadline if they haven’t submitted, and straight away if their files can’t be processed. Viva reminders start when vivas open.</p>
      </section>
      <div className="ch" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="chips">
          {([['all', `All ${t.rows.length}`], ['waiting', `Not submitted ${t.rows.filter((r) => WAITING.includes(r.status)).length}`], ['done', `Submitted ${t.rows.filter((r) => ['submitted', 'late'].includes(r.status)).length}`], ['attention', `Needs attention ${t.rows.filter((r) => ['failed', 'needs_update', 'no_team'].includes(r.status)).length}`]] as const)
            .map(([k, l]) => <button key={k} className={`chip ${show === k ? 'on' : ''}`} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="in" style={{ width: 220 }} aria-label="Search students" placeholder="Search name, roll or team" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn p" disabled={!nudgeable.length || t.status === 'draft'} onClick={async () => { if (await confirm(`Email a reminder to ${nudgeable.length} student${nudgeable.length > 1 ? 's' : ''} who haven’t submitted?`, 'Send nudges')) nudge(nudgeable.map((r) => r.id)); }}>Nudge all not submitted ({nudgeable.length})</button>
        </div>
      </div>
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="tbl t2">
          <thead><tr><th>Student</th>{t.mode === 'team' && <th>Team</th>}<th>Status</th><th>Detail</th><th>Last nudged</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-testid="tracker-row">
                <td><b>{r.name}</b><div className="ms">{r.roll} · {r.section}</div></td>
                {t.mode === 'team' && <td className="ms">{r.team ?? '—'}</td>}
                <td><span className={`pill ${PILL[r.status]}`}>{r.label}</span></td>
                <td className="ms">{r.note ?? (r.submittedAt ? `${when(r.submittedAt)} · ${r.receipt}${r.lateDays ? ` · ${r.lateDays} day${r.lateDays > 1 ? 's' : ''} late` : ''}` : '—')}</td>
                <td className="ms">{when(r.lastNudgedAt) || '—'}</td>
                <td>{!['submitted', 'late'].includes(r.status) && <button className="abtn" disabled={!r.canNudge || t.status === 'draft'} title={r.canNudge ? '' : 'Nudged in the last 12 hours'} onClick={() => nudge([r.id])}>Nudge</button>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="sub">No students match.</td></tr>}
          </tbody>
        </table>
      </div>
      {node}
    </>
  );
}

// ---------------- Teams (F-TEAM-02) ----------------
function TeamsTab({ id, onChange }: { id: string; onChange: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data: d, error, loading, reload, setData } = useApi<Teams>(`/v1/assessments/${id}/teams`);
  if (loading && !d) return <Loading />;
  if (error || !d) return <ErrorCard error={error} retry={reload} />;
  const open = d.teams.filter((t) => t.members.length < d.max);
  async function run(path: string, method: string, body: unknown, done: string) {
    try { setData(await api<Teams>(`/v1/assessments/${id}${path}`, json(method, body))); toast(done); onChange(); } catch (e) { toast(errText(e)); }
  }
  const disputes = d.teams.flatMap((t) => t.disputes.map((x) => ({ ...x, team: t })));
  return (
    <>
      <section className="card hcard" data-testid="lock">
        <div className="ch">
          <span>{d.locked ? <><span className="pill n">Locked</span> Only you can change teams now.</> : <><span className="pill b">Open</span> Students are forming teams of {d.min === d.max ? d.max : `${d.min} to ${d.max}`}{d.lockAt ? `. They lock automatically ${when(d.lockAt)}.` : '.'}</>}</span>
          <button className="btn" onClick={async () => { if (d.locked || await confirm('Students won’t be able to join, leave or invite any more. Pending invites are cancelled.', 'Lock teams now')) run('/teams/lock', 'POST', { locked: !d.locked }, d.locked ? 'Teams unlocked' : 'Teams locked'); }}>{d.locked ? 'Unlock teams' : 'Lock teams now'}</button>
        </div>
      </section>

      {disputes.map((x) => (
        <section key={x.id} className="card hcard" data-testid="dispute" style={{ borderColor: 'var(--r)' }}>
          <div className="ch"><b>Disputed claim · {x.team.name}</b><span className="pill r">Needs your decision</span></div>
          <p style={{ margin: 0 }}><b>{x.by}</b> says <b>{x.owner}</b> did not build “{x.part}”: “{x.reason}”</p>
          <div className="acts" style={{ justifyContent: 'flex-start' }}>
            <button className="btn" onClick={() => run(`/disputes/${x.id}`, 'POST', { action: 'keep' }, 'Claim kept. The team was told.')}>Keep {x.owner.split(' ')[0]}’s claim</button>
            <select className="in" style={{ width: 'auto' }} aria-label={`Give ${x.part} to`} value="" onChange={(e) => e.target.value && run(`/disputes/${x.id}`, 'POST', { action: 'reassign', ownerId: e.target.value }, 'Part reassigned. The team was told.')}>
              <option value="">Give the part to…</option>{x.team.members.filter((m) => m.id !== x.ownerId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
        </section>
      ))}

      {d.unassigned.length > 0 && (
        <section className="card hcard" data-testid="unassigned">
          <div className="ch"><b>{d.unassigned.length} student{d.unassigned.length > 1 ? 's are' : ' is'} not on a team</b>
            {!d.locked && <button className="btn" onClick={async () => { try { const r = await api<{ sent: number }>(`/v1/assessments/${id}/nudges`, json('POST', { userIds: d.unassigned.map((u) => u.id) })); toast(`Nudge sent to ${r.sent}`); } catch (e) { toast(errText(e)); } }}>Nudge them</button>}</div>
          {!d.locked && <p className="ms" style={{ margin: 0 }}>Students form their own teams. Once teams lock, place anyone left here.</p>}
          {d.unassigned.map((u) => (
            <div key={u.id} className="lrow" style={{ padding: '6px 0' }}>
              <span style={{ flex: 1 }}>{u.name} <span className="ms mono">{u.roll}</span> <span className="ms">· {u.section}</span></span>
              <select className="in" style={{ width: 'auto' }} aria-label={`Place ${u.name}`} value="" disabled={!open.length} onChange={(e) => e.target.value && run(`/teams/${e.target.value}/members`, 'POST', { userId: u.id }, `${u.name} placed`)}>
                <option value="">{open.length ? 'Add to team…' : 'Every team is full'}</option>{open.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.members.length}/{d.max})</option>)}
              </select>
            </div>
          ))}
        </section>
      )}

      {!d.teams.length && <div className="card"><b>No teams yet</b><p className="sub">Students create teams and invite classmates from the assessment brief.</p></div>}
      <div className="grid g2">
        {d.teams.map((t) => (
          <article key={t.id} className="card hcard" data-testid="team">
            <div className="ch"><h2>{t.name}</h2><span className={`pill ${t.members.length < d.min ? 'a' : 'n'}`}>{t.members.length} of {d.max}</span></div>
            {t.members.map((m) => (
              <div key={m.id} className="lrow" style={{ padding: '4px 0' }}><span style={{ flex: 1 }}>{m.name} <span className="ms mono">{m.roll}</span>{d.crossSection && <span className="ms"> · {m.section}</span>}</span>
                {d.locked && !t.submitted && <button className="abtn icon del" aria-label={`Remove ${m.name} from ${t.name}`} onClick={async () => { if (await confirm(`Move ${m.name} out of ${t.name}? Parts they claimed become unclaimed.`, 'Remove', true)) run(`/teams/${t.id}/members/${m.id}`, 'DELETE', undefined, `${m.name} removed`); }}>✕</button>}</div>
            ))}
            {t.parts.length > 0 && <div className="ms">Parts: {t.parts.map((p) => `${p.name} (${p.owner?.split(' ')[0] ?? 'unclaimed'})`).join(' · ')}</div>}
            <div>{t.submitted ? <span className="pill g">Submitted</span> : <span className="pill n">Not submitted</span>}{t.members.length < d.min && <span className="pill a" style={{ marginLeft: 6 }}>Below {d.min} members</span>}</div>
          </article>
        ))}
      </div>
      {node}
    </>
  );
}
