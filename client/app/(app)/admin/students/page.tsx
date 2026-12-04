'use client';
import { useEffect, useState } from 'react';
import { ImportWizard } from '@/components/import-wizard';
import { Icon } from '@/components/icons';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Field, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi, waitForJob } from '@/lib/hooks';

interface Student { id: string; name: string; email: string; rollNo: string | null; status: string; lastLoginAt: string | null }
interface Batch { name: string; section: string; courses: string[]; students: Student[]; total: number }
interface Imp { id: string; kind: string; fileName: string; status: string; totals: { rows?: number; added?: number; skipped?: number; removedUsers?: number }; createdAt: string; by: string }

/** Students (F-PROG-10) + imports (F-PROG-03/09) on one page. */
export default function StudentsPage() { return <RoleGate role="programme_admin"><Students /></RoleGate>; }

function Students() {
  const toast = useToast();
  const { confirm, node: confirmNode } = useConfirm();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, error, loading, reload } = useApi<{ batches: Batch[] }>(`/v1/programme/students${debounced ? `?q=${encodeURIComponent(debounced)}` : ''}`);
  const imports = useApi<{ items: Imp[] }>('/v1/programme/imports');
  const [wizard, setWizard] = useState(false);
  const [form, setForm] = useState<{ batch: string; student?: Student } | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const refresh = () => { reload(); imports.reload(); };
  async function remove(s: Student, batch: string) {
    if (!await confirm(`Remove ${s.name} from ${batch}? They lose access to its courses. Their history is kept.`, 'Remove', true)) return;
    try { await api(`/v1/programme/students/${s.id}?batch=${encodeURIComponent(batch)}`, json('DELETE')); toast(`${s.name} removed`); reload(); } catch (e) { toast(errText(e)); }
  }
  async function invite(s: Student) {
    try { await api(`/v1/programme/students/${s.id}/invite`, json('POST')); toast(`Invite sent to ${s.email}`); } catch (e) { toast(errText(e)); }
  }
  async function undo(i: Imp) {
    if (!await confirm(`Undo ${i.fileName}? People it added who have not signed in yet are removed.`, 'Undo import', true)) return;
    try { const out = await waitForJob<{ removedUsers: number; keptUsers: number }>(await api(`/v1/programme/imports/${i.id}/undo`, json('POST')));
      toast(`Import undone: ${out.removedUsers} removed${out.keptUsers ? `, ${out.keptUsers} kept (already signed in)` : ''}`); refresh(); } catch (e) { toast(errText(e)); }
  }

  const batches = data?.batches ?? [];
  return (
    <main className="wrap">
      <div className="head">
        <div><h1>Students</h1><p className="sub">Rosters by section. Import a file or add students one by one.</p></div>
        <div className="hact">
          <label className="sbox"><Icon n="people" /><input aria-label="Search students" placeholder="Search name, roll number or email" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <button className="btn p" onClick={() => setWizard(true)}>Import</button>
        </div>
      </div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {batches.map((b) => {
        const expanded = open === b.name || !!debounced;
        const shown = expanded ? b.students : b.students.slice(0, 5);
        return (
          <section className="card" style={{ padding: 0 }} key={b.name} data-testid="batch">
            <div className="cardhead">
              <div><h2>{b.section}</h2><div className="ms">{b.name} · {b.total} students · {b.courses.join(', ')}</div></div>
              <button className="btn" onClick={() => setForm({ batch: b.name })}>+ Add student</button>
            </div>
            <table className="tbl">
              <thead><tr><th>Roll number</th><th>Name</th><th>Email</th><th>Signed in</th><th /></tr></thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id}>
                    <td className="mono">{s.rollNo}</td><td><b>{s.name}</b></td><td className="ms">{s.email}</td>
                    <td>{s.lastLoginAt ? <span className="pill g">Yes</span> : <span className="pill n">Not yet</span>}</td>
                    <td><div className="acts">
                      {!s.lastLoginAt && <button className="abtn" onClick={() => invite(s)}>Send invite</button>}
                      <button className="abtn" onClick={() => setForm({ batch: b.name, student: s })}>Edit</button>
                      <button className="abtn del" onClick={() => remove(s, b.name)}>Remove</button>
                    </div></td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={5} className="sub">{debounced ? 'No matches in this section.' : 'No students yet.'}</td></tr>}
              </tbody>
            </table>
            {!debounced && b.students.length > 5 && <div className="cardfoot" style={{ padding: '10px 20px', marginTop: 0 }}><button className="lnk" style={{ background: 'none', border: 0 }} onClick={() => setOpen(expanded ? null : b.name)}>{expanded ? 'Show fewer' : `Show all ${b.students.length}`}</button></div>}
          </section>
        );
      })}

      <section className="card" style={{ padding: 0 }}>
        <div className="cardhead"><h2>Recent imports</h2></div>
        {(imports.data?.items ?? []).length === 0 && <div className="lrow sub">No imports yet.</div>}
        {(imports.data?.items ?? []).map((i) => (
          <div className="lrow" key={i.id} data-testid="import-row">
            <div style={{ flex: 1 }}><b style={{ fontSize: 14 }}>{i.fileName}</b><div className="ms">{i.kind} · {i.by} · {new Date(i.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div>
            <span className={`pill ${i.status === 'committed' ? 'g' : i.status === 'undone' ? 'n' : 'a'}`}>{i.status === 'committed' ? `${i.totals.added ?? 0} added` : i.status === 'undone' ? 'Undone' : 'Not finished'}</span>
            {i.status === 'committed' && <button className="abtn" onClick={() => undo(i)}>Undo</button>}
          </div>
        ))}
      </section>

      {wizard && <ImportWizard batches={batches.map((b) => b.name)} onClose={() => setWizard(false)} onDone={refresh} />}
      {form && <StudentForm batch={form.batch} student={form.student} onClose={() => setForm(null)} onSaved={(m) => { toast(m); setForm(null); reload(); }} />}
      {confirmNode}
    </main>
  );
}

function StudentForm({ batch, student, onClose, onSaved }: { batch: string; student?: Student; onClose: () => void; onSaved: (msg: string) => void }) {
  const [v, setV] = useState({ name: student?.name ?? '', email: student?.email ?? '', rollNo: student?.rollNo ?? '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (student) await api(`/v1/programme/students/${student.id}`, json('PATCH', { name: v.name, rollNo: v.rollNo }));
      else await api('/v1/programme/students', json('POST', { ...v, batch }));
      onSaved(student ? `${v.name} updated` : `${v.name} added and invited`);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <Modal title={student ? `Edit ${student.name}` : `Add a student to ${batch.split(' · ').pop()}`} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <Field label="Name" id="st-name"><input id="st-name" className="in" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="University email" id="st-email" hint={student ? 'Email cannot be changed here.' : 'They get an invite to sign in.'}><input id="st-email" className="in" type="email" required disabled={!!student} value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Roll number" id="st-roll"><input id="st-roll" className="in mono" required value={v.rollNo} onChange={(e) => setV({ ...v, rollNo: e.target.value.toUpperCase() })} /></Field>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={busy}>{busy ? 'Saving…' : student ? 'Save' : 'Add student'}</button></div>
      </form>
    </Modal>
  );
}
