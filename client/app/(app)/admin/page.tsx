'use client';
import { OUTCOMES_ENABLED } from '@projx/shared';
import { useState } from 'react';
import { CoEditor } from '@/components/co-editor';
import { Icon } from '@/components/icons';
import { RoleGate } from '@/components/role-gate';
import { Drawer, ErrorCard, Loading, errText, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';

type Attention =
  | { kind: 'co_approval' | 'unstaffed' | 'grading_overdue'; courseId: string; title: string; detail: string }
  | { kind: 'invite_expired'; inviteId: string; title: string; detail: string };
interface Row { id: string; code: string; name: string; archived?: boolean; sections: string[]; faculty: string | null; enrolled: number; submitted: number; vivaDone: number; graded: number; published: number; cos: { total: number; pending: number }; overdue: boolean }
interface Progress { programme: string; term: { name: string; gradingDueOn: string | null } | null; attention: Attention[]; kpis: { courses: number; students: number; submittedPct: number; vivaPct: number; gradedPct: number; overdue: number; cosPending: number; unstaffed: number } | null; rows: Row[] }
interface People { people: { id: string; name: string; roles: string[]; status: string }[] }

const ICON: Record<Attention['kind'], [string, string]> = { co_approval: ['outcome', 'a'], unstaffed: ['people', 'r'], invite_expired: ['bell', 'a'], grading_overdue: ['queue', 'r'] };

/** Programme dashboard (F-PROG-07): the admin's action hub. Everything that needs the admin has a one-click action here. */
export default function AdminDashboard() {
  return <RoleGate role="programme_admin"><Dashboard /></RoleGate>;
}

function Dashboard() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi<Progress>('/v1/programme/progress');
  const people = useApi<People>('/v1/programme/people');
  const [review, setReview] = useState<{ courseId: string; title: string } | null>(null);
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');

  if (loading && !data) return <main className="wrap"><Loading /></main>;
  if (error || !data) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  if (!data.term) return <main className="wrap"><div className="card"><h1>Set up your first term</h1><p className="sub">Add the term dates and courses to get started.</p><a className="btn p" style={{ marginTop: 14 }} href="/admin/settings">Open term setup</a></div></main>;

  const faculty = (people.data?.people ?? []).filter((p) => p.roles.includes('faculty') && p.status === 'active');
  async function act(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key);
    try { await fn(); toast(done); await reload(); } catch (e) { toast(errText(e)); } finally { setBusy(''); }
  }
  const k = data.kpis!;
  const attention = data.attention.filter((a) => OUTCOMES_ENABLED || a.kind !== 'co_approval');
  return (
    <main className="wrap">
      <div className="head"><div><h1>{data.programme}</h1><p className="sub">{data.term.name}{data.term.gradingDueOn ? ` · grading due ${new Date(data.term.gradingDueOn).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</p></div></div>
      <div className={`grid ${OUTCOMES_ENABLED ? 'g4' : 'g3'}`}>
        <Kpi icon="tpl" label="Courses" value={k.courses} sub={`${k.unstaffed} without faculty`} tone={k.unstaffed ? 'r' : ''} />
        <Kpi icon="people" label="Students" value={k.students} sub="Enrolled this term" tone="b" />
        {OUTCOMES_ENABLED && <Kpi icon="outcome" label="Outcomes to approve" value={k.cosPending} sub="Courses waiting on you" tone={k.cosPending ? 'a' : 'g'} />}
        <Kpi icon="queue" label="Grading overdue" value={k.overdue} sub="Courses past the due date" tone={k.overdue ? 'r' : 'g'} />
      </div>

      <section className="card" style={{ padding: 0 }} aria-labelledby="att-h">
        <div className="cardhead"><h2 id="att-h">Needs your attention</h2><span className="pill n">{attention.length}</span></div>
        {attention.length === 0 && <div className="lrow" data-testid="all-clear"><span className="pill g">All clear</span><span className="sub" style={{ margin: 0 }}>Nothing is waiting on you.</span></div>}
        {attention.map((a, i) => {
          const [ic, tone] = ICON[a.kind];
          return (
            <div className="lrow" key={i} data-testid="attention-item" style={{ flexWrap: 'wrap' }}>
              <span className={`kic ${tone}`} style={{ width: 36, height: 36 }}><Icon n={ic} /></span>
              <div style={{ flex: '1 1 260px' }}><b style={{ fontSize: 14 }}>{a.title}</b><div className="ms">{a.detail}</div></div>
              <div className="acts">
                {a.kind === 'co_approval' && <button className="btn p" onClick={() => setReview({ courseId: a.courseId, title: a.title.split(':')[0] })}>Review and approve</button>}
                {a.kind === 'unstaffed' && (
                  <>
                    <select aria-label={`Faculty for ${a.title.split(':')[0]}`} value={assign[a.courseId] ?? ''} onChange={(e) => setAssign({ ...assign, [a.courseId]: e.target.value })}>
                      <option value="">Choose faculty</option>{faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                    <button className="btn p" disabled={!assign[a.courseId] || busy === a.courseId}
                      onClick={() => act(a.courseId, () => api(`/v1/programme/courses/${a.courseId}/staff`, json('PUT', { staff: [{ userId: assign[a.courseId], isOwner: true }] })), 'Faculty assigned')}>Assign</button>
                  </>
                )}
                {a.kind === 'invite_expired' && <button className="btn" disabled={busy === a.inviteId} onClick={() => act(a.inviteId, () => api(`/v1/programme/people/invites/${a.inviteId}/resend`, json('POST')), 'Invite sent again')}>Resend invite</button>}
                {a.kind === 'grading_overdue' && <span className="pill r">Nudges arrive in M7</span>}
              </div>
            </div>
          );
        })}
      </section>

      <section className="card" style={{ padding: 0 }} aria-labelledby="crs-h">
        <div className="cardhead"><h2 id="crs-h">Courses</h2><span className="ms">Submissions, vivas and grades fill in as the term runs</span></div>
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl t2">
            <thead><tr><th>Course</th><th>Faculty</th><th>Enrolled</th><th>Submitted</th><th>Viva done</th><th>Graded</th><th>Published</th>{OUTCOMES_ENABLED && <th>Outcomes</th>}</tr></thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className={r.overdue ? 'lt-flag' : ''}>
                  <td><b>{r.code}</b> {r.name}{r.archived && <> <span className="pill n">Archived by faculty</span></>}<div className="ms">{r.sections.join(', ')}</div></td>
                  <td>{r.faculty ?? <span className="pill r">Not assigned</span>}</td>
                  <td className="mono">{r.enrolled}</td>
                  {[r.submitted, r.vivaDone, r.graded, r.published].map((n, i) => (
                    <td key={i}><div className="pbar"><div className="bar" style={{ width: 60 }}><i style={{ width: `${r.enrolled ? (n / r.enrolled) * 100 : 0}%` }} /></div><span className="mono">{n}</span></div></td>
                  ))}
                  {OUTCOMES_ENABLED && <td>{r.cos.pending ? <span className="pill a">{r.cos.pending} to approve</span> : r.cos.total ? <span className="pill g">{r.cos.total} approved</span> : <span className="pill n">None yet</span>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {review && (
        <Drawer title={`${review.title}: course outcomes`} sub="Check each outcome maps to at least one PO, then approve." onClose={() => setReview(null)}>
          <CoEditor courseId={review.courseId} onDone={() => { setReview(null); reload(); }} />
        </Drawer>
      )}
    </main>
  );
}

function Kpi({ icon, label, value, sub, tone }: { icon: string; label: string; value: number; sub: string; tone: string }) {
  return <div className="card kpi"><span className={`kic ${tone}`}><Icon n={icon} /></span><div><div className="kl">{label}</div><div className="kv">{value}</div><div className="ks">{sub}</div></div></div>;
}
