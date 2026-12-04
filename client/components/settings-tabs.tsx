'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_POLICY, VIVA_LANGUAGES, type Policy } from '@projx/shared';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { ErrorCard, Field, Loading, Modal, errText, useConfirm, useToast } from './ui';

const d = (s: string | null | undefined) => (s ? s.slice(0, 10) : '');
const nice = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// ================= Term and courses (F-PROG-02) =================
interface Course { id: string; code: string; name: string; credits: number; archivedAt?: string | null; sections: { id: string; name: string; batch: string | null; students: number }[]; staff: { id: string; name: string; isOwner: boolean }[] }
interface TermData { term: { id: string; name: string; startsOn: string; endsOn: string; gradingDueOn: string | null } | null; courses: Course[] }
interface Person { id: string; name: string; email: string; roles: string[]; courses: string[]; status: string; lastLoginAt: string | null; you: boolean }
interface PeopleData { people: Person[]; invites: { id: string; name: string; email: string; role: string; createdAt: string; expiresAt: string; expired: boolean }[] }

export function TermTab() {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data, error, loading, reload } = useApi<TermData>('/v1/programme/term');
  const people = useApi<PeopleData>('/v1/programme/people');
  const [t, setT] = useState({ name: '', startsOn: '', endsOn: '', gradingDueOn: '' });
  const [err, setErr] = useState('');
  const [course, setCourse] = useState<Course | 'new' | null>(null);
  useEffect(() => { if (data?.term) setT({ name: data.term.name, startsOn: d(data.term.startsOn), endsOn: d(data.term.endsOn), gradingDueOn: d(data.term.gradingDueOn) }); }, [data]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;
  const faculty = (people.data?.people ?? []).filter((p) => p.roles.includes('faculty') && p.status === 'active');

  async function saveTerm(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const body = { ...t, gradingDueOn: t.gradingDueOn || null };
    try { await api(data!.term ? `/v1/programme/term/${data!.term.id}` : '/v1/programme/term', json(data!.term ? 'PATCH' : 'POST', body)); toast('Term saved'); reload(); } catch (e) { setErr(errText(e)); }
  }
  async function assign(c: Course, userId: string) {
    try { await api(`/v1/programme/courses/${c.id}/staff`, json('PUT', { staff: userId ? [{ userId, isOwner: true }] : [] })); toast(userId ? 'Faculty assigned' : 'Faculty removed'); reload(); } catch (e) { toast(errText(e)); }
  }
  async function del(c: Course) {
    if (!await confirm(`Delete ${c.code} ${c.name}? This cannot be undone.`, 'Delete course', true)) return;
    try { await api(`/v1/programme/courses/${c.id}`, json('DELETE')); toast(`${c.code} deleted`); reload(); } catch (e) { toast(errText(e)); }
  }
  return (
    <>
      <form className="card" onSubmit={saveTerm} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2>Term</h2>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <div className="grid g4">
          <Field label="Name" id="t-name"><input id="t-name" required value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
          <Field label="Starts" id="t-start"><input id="t-start" type="date" required value={t.startsOn} onChange={(e) => setT({ ...t, startsOn: e.target.value })} /></Field>
          <Field label="Ends" id="t-end"><input id="t-end" type="date" required value={t.endsOn} onChange={(e) => setT({ ...t, endsOn: e.target.value })} /></Field>
          <Field label="Grading due" id="t-due"><input id="t-due" type="date" value={t.gradingDueOn} onChange={(e) => setT({ ...t, gradingDueOn: e.target.value })} /></Field>
        </div>
        <div><button className="btn p">Save term</button></div>
      </form>
      <section className="card" style={{ padding: 0 }}>
        <div className="cardhead"><h2>Courses</h2><button className="btn p" disabled={!data.term} onClick={() => setCourse('new')}>+ Add course</button></div>
        <table className="tbl">
          <thead><tr><th>Course</th><th>Sections</th><th>Faculty</th><th /></tr></thead>
          <tbody>
            {data.courses.map((c) => {
              const owner = c.staff.find((s) => s.isOwner) ?? c.staff[0];
              return (
                <tr key={c.id} data-testid="course-row">
                  <td><b>{c.code}</b> {c.name}{c.archivedAt && <> <span className="pill n">Archived by faculty</span></>}<div className="ms">{c.credits} credits</div></td>
                  <td className="ms">{c.sections.map((s) => `${s.name} (${s.students})`).join(', ')}</td>
                  <td><select aria-label={`Faculty for ${c.code}`} value={owner?.id ?? ''} onChange={(e) => assign(c, e.target.value)}>
                    <option value="">Not assigned</option>{faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select></td>
                  <td><div className="acts"><button className="abtn" onClick={() => setCourse(c)}>Edit</button><button className="abtn del" onClick={() => del(c)}>Delete</button></div></td>
                </tr>
              );
            })}
            {!data.courses.length && <tr><td colSpan={4} className="sub">No courses yet.</td></tr>}
          </tbody>
        </table>
      </section>
      {course && <CourseForm course={course === 'new' ? null : course} known={[...new Set(data.courses.flatMap((c) => c.sections.map((s) => s.name)))]} onClose={() => setCourse(null)} onSaved={(m) => { toast(m); setCourse(null); reload(); }} />}
      {node}
    </>
  );
}

function CourseForm({ course, known, onClose, onSaved }: { course: Course | null; known: string[]; onClose: () => void; onSaved: (m: string) => void }) {
  const [v, setV] = useState({ code: course?.code ?? '', name: course?.name ?? '', credits: course?.credits ?? 4, sections: course?.sections.map((s) => s.name) ?? [] as string[] });
  const [newSec, setNewSec] = useState('');
  const [err, setErr] = useState('');
  const toggle = (s: string) => setV({ ...v, sections: v.sections.includes(s) ? v.sections.filter((x) => x !== s) : [...v.sections, s] });
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const sections = newSec.trim() ? [...v.sections, newSec.trim()] : v.sections;
    try { await api(course ? `/v1/programme/courses/${course.id}` : '/v1/programme/courses', json(course ? 'PATCH' : 'POST', { ...v, code: v.code.toUpperCase(), sections })); onSaved(course ? `${v.code} updated` : `${v.code.toUpperCase()} added`); }
    catch (e) { setErr(errText(e)); }
  }
  return (
    <Modal title={course ? `Edit ${course.code}` : 'Add a course'} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <div className="grid g2">
          <Field label="Code" id="c-code"><input id="c-code" className="in mono" required placeholder="CS4202" value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase() })} /></Field>
          <Field label="Credits" id="c-cr"><input id="c-cr" className="in" type="number" min={1} max={10} value={v.credits} onChange={(e) => setV({ ...v, credits: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Name" id="c-name"><input id="c-name" className="in" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="lbl">Sections</legend>
          <div className="chips">{[...new Set([...known, ...v.sections])].map((s) => <button type="button" key={s} className={`chip ${v.sections.includes(s) ? 'on' : ''}`} aria-pressed={v.sections.includes(s)} onClick={() => toggle(s)}>{s}</button>)}</div>
          <input aria-label="New section name" placeholder="Or add a new section" value={newSec} onChange={(e) => setNewSec(e.target.value)} style={{ marginTop: 8, width: '100%' }} />
        </fieldset>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p">{course ? 'Save' : 'Add course'}</button></div>
      </form>
    </Modal>
  );
}

// ================= People and roles (F-PROG-08) =================
export function PeopleTab() {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data, error, loading, reload } = useApi<PeopleData>('/v1/programme/people');
  const [inv, setInv] = useState(false);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;
  const call = async (p: Promise<unknown>, m: string) => { try { await p; toast(m); reload(); } catch (e) { toast(errText(e)); } };
  return (
    <>
      <section className="card" style={{ padding: 0 }}>
        <div className="cardhead"><h2>People</h2><button className="btn p" onClick={() => setInv(true)}>Invite faculty</button></div>
        <table className="tbl">
          <thead><tr><th>Name</th><th>Role</th><th>Courses</th><th>Last signed in</th><th /></tr></thead>
          <tbody>
            {data.people.map((p) => (
              <tr key={p.id} data-testid="person-row" style={{ opacity: p.status === 'deactivated' ? 0.55 : 1 }}>
                <td><b>{p.name}</b>{p.you && <span className="pill n" style={{ marginLeft: 6 }}>You</span>}<div className="ms">{p.email}</div></td>
                <td>{p.roles.map((r) => <span key={r} className="pill n" style={{ marginRight: 4 }}>{r === 'programme_admin' ? 'Programme admin' : 'Faculty'}</span>)}</td>
                <td className="ms">{p.courses.join(', ') || '—'}</td>
                <td className="ms">{p.status === 'deactivated' ? <span className="pill r">Deactivated</span> : nice(p.lastLoginAt)}</td>
                <td>{!p.you && <div className="acts">
                  <button className="abtn" onClick={() => call(api(`/v1/programme/people/${p.id}`, json('PATCH', { active: p.status === 'deactivated' })), p.status === 'deactivated' ? `${p.name} can sign in again` : `${p.name} deactivated`)}>{p.status === 'deactivated' ? 'Reactivate' : 'Deactivate'}</button>
                  <button className="abtn del" onClick={async () => { if (await confirm(`Remove ${p.name} from this programme? Their course assignments are removed too.`, 'Remove', true)) call(api(`/v1/programme/people/${p.id}`, json('DELETE')), `${p.name} removed`); }}>Remove</button>
                </div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card" style={{ padding: 0 }}>
        <div className="cardhead"><h2>Pending invites</h2><span className="pill n">{data.invites.length}</span></div>
        {!data.invites.length && <div className="lrow sub">No pending invites.</div>}
        {data.invites.map((i) => (
          <div className="lrow" key={i.id} data-testid="invite-row">
            <div style={{ flex: 1 }}><b style={{ fontSize: 14 }}>{i.name}</b><div className="ms">{i.email} · invited {nice(i.createdAt)}</div></div>
            {i.expired ? <span className="pill r">Expired</span> : <span className="pill a">Expires {nice(i.expiresAt)}</span>}
            <button className="abtn" onClick={() => call(api(`/v1/programme/people/invites/${i.id}/resend`, json('POST')), 'Invite sent again')}>Resend</button>
            <button className="abtn del" onClick={() => call(api(`/v1/programme/people/invites/${i.id}`, json('DELETE')), 'Invite revoked')}>Revoke</button>
          </div>
        ))}
      </section>
      {inv && <InviteForm onClose={() => setInv(false)} onSaved={(m) => { toast(m); setInv(false); reload(); }} />}
      {node}
    </>
  );
}

function InviteForm({ onClose, onSaved }: { onClose: () => void; onSaved: (m: string) => void }) {
  const [v, setV] = useState({ name: '', email: '', note: '' });
  const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try { await api('/v1/programme/people/invites', json('POST', { ...v, role: 'faculty', note: v.note || undefined })); onSaved(`Invite sent to ${v.email}`); } catch (e) { setErr(errText(e)); }
  }
  return (
    <Modal title="Invite faculty" onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <Field label="Name" id="i-name"><input id="i-name" className="in" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="University email" id="i-email" hint="The invite expires after 7 days."><input id="i-email" className="in" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Note (optional)" id="i-note"><input id="i-note" className="in" placeholder="e.g. CS4101 Capstone, Section C" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p">Send invite</button></div>
      </form>
    </Modal>
  );
}

// ================= Policies (F-PROG-05, F-PROG-11) =================
export function PoliciesTab() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ version: number; updatedAt: string | null; data: Policy }>('/v1/programme/policy');
  const [p, setP] = useState<Policy>(DEFAULT_POLICY);
  const [err, setErr] = useState('');
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (data) { setP(data.data); setDirty(false); } }, [data]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;
  const set = <K extends keyof Policy>(k: K, patch: Partial<Policy[K]>) => { setP({ ...p, [k]: { ...p[k], ...patch } }); setDirty(true); };
  const num = (k: keyof Policy, f: string, label: string, min: number, max: number, suffix = '') => (
    <Field label={label} id={`p-${k}-${f}`}><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <input id={`p-${k}-${f}`} type="number" min={min} max={max} style={{ width: 90 }} value={(p[k] as Record<string, number>)[f]} onChange={(e) => set(k, { [f]: Number(e.target.value) } as never)} />{suffix && <span className="ms">{suffix}</span>}
    </div></Field>
  );
  const tog = (k: keyof Policy, f: string, label: string) => (
    <label className="tog"><input type="checkbox" checked={(p[k] as Record<string, boolean>)[f]} onChange={(e) => set(k, { [f]: e.target.checked } as never)} /><span />{label}</label>
  );
  async function save() {
    setErr('');
    try { await api('/v1/programme/policy', json('PUT', p)); toast('Policies saved. Published assessments keep their version.'); reload(); } catch (e) { setErr(errText(e)); }
  }
  return (
    <>
      <p className="sub" style={{ margin: 0 }}>Version {data.version}{data.updatedAt ? `, saved ${nice(data.updatedAt)}` : ''}. Changes apply to assessments published after you save.</p>
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
      <div className="grid g2">
        <section className="card hcard"><h2>Integrity lights</h2>
          <div className="grid g2">{num('integrity', 'similarityAmberPct', 'Similarity amber above', 0, 100, '%')}{num('integrity', 'similarityRedPct', 'Similarity red above', 0, 100, '%')}
            {num('integrity', 'authorshipAmberPct', 'Authorship amber below', 0, 100, '%')}{num('integrity', 'authorshipRedPct', 'Authorship red below', 0, 100, '%')}
            {num('integrity', 'citationFlagMin', 'Citations not found for amber', 1, 20)}</div>
        </section>
        <section className="card hcard"><h2>Viva</h2>
          <div className="grid g2">{num('viva', 'minMinutes', 'Shortest viva', 3, 20, 'min')}{num('viva', 'maxMinutes', 'Longest viva', 3, 30, 'min')}
            {num('viva', 'maxRetakes', 'Retakes faculty can grant', 0, 3)}{num('viva', 'repeatsPerQuestion', 'Repeats per question', 0, 3)}</div>
          {tog('viva', 'practiceEnabled', 'Students can take one practice viva')}
        </section>
        <section className="card hcard"><h2>Deadlines and appeals</h2>
          {tog('late', 'allowed', 'Accept late submissions')}
          {p.late.allowed && <div className="grid g2">{num('late', 'graceDays', 'Accept up to', 0, 14, 'days late')}{num('late', 'penaltyPctPerDay', 'Penalty', 0, 100, '% per day')}</div>}
          {num('appeals', 'windowDays', 'Appeal window', 1, 30, 'days after grades are published')}
        </section>
        <section className="card hcard"><h2>What students see</h2>
          {tog('visibility', 'showPerCriterion', 'Score for each rubric criterion')}{tog('visibility', 'showTranscript', 'Their own viva transcript')}
          {tog('visibility', 'showCitationFlags', 'Citations that could not be found')}{tog('visibility', 'showSimilarity', 'Their similarity percentage')}
        </section>
        <section className="card hcard"><h2>Languages and fairness</h2>
          <p className="ms" style={{ margin: 0 }}>Accent, grammar and fluency are never scored. Only the content is.</p>
          <div className="chips">{VIVA_LANGUAGES.map((l) => {
            const on = p.languages.enabled.includes(l);
            return <button type="button" key={l} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={l === 'English'} title={l === 'English' ? 'English is always on' : undefined}
              onClick={() => set('languages', { enabled: on ? p.languages.enabled.filter((x) => x !== l) : [...p.languages.enabled, l] })}>{l}</button>;
          })}</div>
        </section>
        <section className="card hcard"><h2>Accessibility</h2>
          {tog('accessibility', 'textOnlyAllowed', 'Allow text-only viva with an approved accommodation')}
          <Field label="Extra time" id="p-extra"><select id="p-extra" value={p.accessibility.extraTimePct} onChange={(e) => set('accessibility', { extraTimePct: Number(e.target.value) as 25 | 50 | 100 })}><option value={25}>25%</option><option value={50}>50%</option><option value={100}>100%</option></select></Field>
          <Field label="Who approves accommodations" id="p-appr"><select id="p-appr" value={p.accessibility.approver} onChange={(e) => set('accessibility', { approver: e.target.value as 'programme_admin' | 'faculty' })}><option value="programme_admin">Programme office</option><option value="faculty">Course faculty</option></select></Field>
        </section>
        <section className="card hcard"><h2>Data security and privacy</h2>
          {num('privacy', 'recordingRetentionDays', 'Delete viva recordings', 1, 365, 'days after the appeal window')}
          {num('privacy', 'integrityReportRetentionDays', 'Delete integrity reports', 30, 730, 'days after grades are published')}
          {tog('privacy', 'researchUseDefault', 'Ask students to allow research use (off by default)')}
          <p className="ms" style={{ margin: 0 }}>Always on: data stored in India, encrypted, and every access logged.</p>
        </section>
      </div>
      <div className="bulk" style={{ position: 'sticky' }}><b>{dirty ? 'You have unsaved changes' : 'All changes saved'}</b><button className="btn" disabled={!dirty} onClick={() => { setP(data.data); setDirty(false); }}>Discard</button><button className="btn p" disabled={!dirty} onClick={save}>Save policies</button></div>
    </>
  );
}

// ================= Outcomes (F-PROG-01) =================
interface Outcome { kind: 'PO' | 'PSO'; code: string; title: string; description?: string | null }
export function OutcomesTab() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ version: number; locked: boolean; items: Outcome[] }>('/v1/programme/outcomes');
  const [rows, setRows] = useState<Outcome[]>([]);
  const [err, setErr] = useState('');
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (data) { setRows(data.items.map(({ kind, code, title, description }) => ({ kind, code, title, description }))); setDirty(false); } }, [data]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;
  const edit = (i: number, patch: Partial<Outcome>) => { setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))); setDirty(true); };
  const add = (kind: 'PO' | 'PSO') => {
    const n = Math.max(0, ...rows.filter((r) => r.kind === kind).map((r) => Number(r.code.replace(/\D/g, '')) || 0)) + 1;
    setRows([...rows, { kind, code: `${kind}${n}`, title: '' }]); setDirty(true);
  };
  /** Paste rows copied from a spreadsheet: "PO10<TAB>Life-long learning". */
  const paste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\t')) return;
    e.preventDefault();
    const extra = text.trim().split(/\r?\n/).map((l) => l.split('\t')).filter((c) => /^(PO|PSO)\d+$/i.test(c[0]?.trim() ?? ''))
      .map((c) => ({ kind: (c[0].trim().toUpperCase().startsWith('PSO') ? 'PSO' : 'PO') as 'PO' | 'PSO', code: c[0].trim().toUpperCase(), title: (c[1] ?? '').trim(), description: (c[2] ?? '').trim() || null }));
    const byCode = new Map(rows.map((r) => [r.code, r])); extra.forEach((x) => byCode.set(x.code, x));
    setRows([...byCode.values()]); setDirty(true); toast(`${extra.length} rows pasted`);
  };
  async function save() {
    setErr('');
    try { await api('/v1/programme/outcomes', json('PUT', { outcomes: rows })); toast(data!.locked ? `Saved as version ${data!.version + 1}` : 'Outcomes saved'); reload(); } catch (e) { setErr(errText(e)); }
  }
  return (
    <section className="card" style={{ padding: 0 }} onPaste={paste}>
      <div className="cardhead"><div><h2>Programme outcomes</h2><div className="ms">Version {data.version}. Tip: paste rows straight from a spreadsheet (code, title, description).</div></div>
        <div className="acts"><button className="btn" onClick={() => add('PO')}>+ PO</button><button className="btn" onClick={() => add('PSO')}>+ PSO</button></div></div>
      {data.locked && <div className="banner warn" style={{ margin: 16 }}><span>Assessments are already published against these outcomes. Saving creates version {data.version + 1}.</span></div>}
      {err && <div className="banner warn" role="alert" style={{ margin: 16 }}><span>{err}</span></div>}
      <table className="tbl">
        <thead><tr><th style={{ width: 110 }}>Code</th><th>Title</th><th>Description</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} data-testid="outcome-row">
              <td><input aria-label={`Code ${i + 1}`} className="mono" style={{ width: 90 }} value={r.code} onChange={(e) => edit(i, { code: e.target.value.toUpperCase(), kind: e.target.value.toUpperCase().startsWith('PSO') ? 'PSO' : 'PO' })} /></td>
              <td><input aria-label={`Title for ${r.code}`} style={{ width: '100%' }} value={r.title} onChange={(e) => edit(i, { title: e.target.value })} /></td>
              <td><input aria-label={`Description for ${r.code}`} style={{ width: '100%' }} value={r.description ?? ''} onChange={(e) => edit(i, { description: e.target.value })} /></td>
              <td><button className="abtn icon del" aria-label={`Remove ${r.code}`} onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }}>✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cardfoot" style={{ padding: '12px 20px', marginTop: 0 }}><span className="ms">{rows.filter((r) => r.kind === 'PO').length} POs · {rows.filter((r) => r.kind === 'PSO').length} PSOs</span><button className="btn p" disabled={!dirty || rows.some((r) => r.title.trim().length < 2)} onClick={save}>Save outcomes</button></div>
    </section>
  );
}

// ================= Rubric templates (F-PROG-06) =================
interface Tpl { id: string; name: string; description: string | null; kind: 'capstone' | 'code' | 'report'; criteria: { name: string; marks: number; description: string }[]; published: boolean; usedCount: number }
export function TemplatesTab() {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data, error, loading, reload } = useApi<{ items: Tpl[] }>('/v1/programme/templates');
  const [edit, setEdit] = useState<Tpl | 'new' | null>(null);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;
  async function toggle(t: Tpl) {
    try { await api(`/v1/programme/templates/${t.id}`, json('PATCH', { ...t, description: t.description ?? '', published: !t.published })); toast(t.published ? `${t.name} unpublished` : `${t.name} published to faculty`); reload(); } catch (e) { toast(errText(e)); }
  }
  async function del(t: Tpl) {
    if (!await confirm(`Delete the template "${t.name}"?`, 'Delete', true)) return;
    try { await api(`/v1/programme/templates/${t.id}`, json('DELETE')); toast('Template deleted'); reload(); } catch (e) { toast(errText(e)); }
  }
  return (
    <>
      <div className="head"><p className="sub" style={{ margin: 0 }}>Published templates appear for faculty when they build a rubric.</p><button className="btn p" onClick={() => setEdit('new')}>+ New template</button></div>
      <div className="grid g2">
        {data.items.map((t) => (
          <article className="card hcard" key={t.id} data-testid="template-card">
            <div className="ch"><div><h2>{t.name}</h2><div className="ms">{t.description}</div></div>{t.published ? <span className="pill g">Published</span> : <span className="pill n">Draft</span>}</div>
            <div className="critmini">{t.criteria.map((c, i) => <div key={i}><span>{c.name}</span><b className="mono">{c.marks}</b></div>)}</div>
            <div className="cardfoot"><span className="ms">Used in {t.usedCount} assessment{t.usedCount === 1 ? '' : 's'}</span>
              <div className="acts"><button className="abtn" onClick={() => setEdit(t)}>Edit</button><button className="abtn" onClick={() => toggle(t)}>{t.published ? 'Unpublish' : 'Publish'}</button>{t.usedCount === 0 && <button className="abtn del" onClick={() => del(t)}>Delete</button>}</div></div>
          </article>
        ))}
      </div>
      {edit && <TemplateForm tpl={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={(m) => { toast(m); setEdit(null); reload(); }} />}
      {node}
    </>
  );
}

function TemplateForm({ tpl, onClose, onSaved }: { tpl: Tpl | null; onClose: () => void; onSaved: (m: string) => void }) {
  const [v, setV] = useState({ name: tpl?.name ?? '', description: tpl?.description ?? '', kind: tpl?.kind ?? 'capstone', published: tpl?.published ?? false,
    criteria: tpl?.criteria ?? [{ name: '', marks: 5, description: '' }, { name: 'Viva: explains own work', marks: 5, description: '' }] });
  const [err, setErr] = useState('');
  const total = v.criteria.reduce((s, c) => s + (Number(c.marks) || 0), 0);
  const setC = (i: number, patch: Partial<Tpl['criteria'][number]>) => setV({ ...v, criteria: v.criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try { await api(tpl ? `/v1/programme/templates/${tpl.id}` : '/v1/programme/templates', json(tpl ? 'PATCH' : 'POST', v)); onSaved(tpl ? 'Template saved' : 'Template created'); } catch (e) { setErr(errText(e)); }
  }
  return (
    <Modal title={tpl ? `Edit ${tpl.name}` : 'New rubric template'} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '70vh', overflow: 'auto' }}>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <div className="grid g2">
          <Field label="Name" id="tp-name"><input id="tp-name" className="in" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Kind" id="tp-kind"><select id="tp-kind" className="in" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as Tpl['kind'] })}><option value="capstone">Capstone or project</option><option value="code">Code</option><option value="report">Report</option></select></Field>
        </div>
        <Field label="Description" id="tp-desc"><input id="tp-desc" className="in" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
        <div className="lbl" style={{ marginBottom: 0 }}>Criteria <span className={Math.abs(total - 10) < 1e-9 ? 't-g' : 't-r'}>· {total} of 10 marks</span></div>
        {v.criteria.map((c, i) => (
          <div key={i} className="crit" style={{ display: 'grid', gridTemplateColumns: '1fr 80px 32px', gap: 8 }}>
            <input aria-label={`Criterion ${i + 1} name`} required placeholder="Criterion" value={c.name} onChange={(e) => setC(i, { name: e.target.value })} />
            <input aria-label={`Criterion ${i + 1} marks`} type="number" step={0.5} min={0.5} max={10} value={c.marks} onChange={(e) => setC(i, { marks: Number(e.target.value) })} />
            <button type="button" className="abtn icon del" aria-label={`Remove criterion ${i + 1}`} disabled={v.criteria.length === 1} onClick={() => setV({ ...v, criteria: v.criteria.filter((_, j) => j !== i) })}>✕</button>
            <input aria-label={`Criterion ${i + 1} description`} placeholder="What good work looks like (optional)" style={{ gridColumn: '1 / 3' }} value={c.description} onChange={(e) => setC(i, { description: e.target.value })} />
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setV({ ...v, criteria: [...v.criteria, { name: '', marks: 1, description: '' }] })}>+ Add criterion</button>
        <label className="tog"><input type="checkbox" checked={v.published} onChange={(e) => setV({ ...v, published: e.target.checked })} /><span />Publish to faculty</label>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={Math.abs(total - 10) > 1e-9}>Save template</button></div>
      </form>
    </Modal>
  );
}
