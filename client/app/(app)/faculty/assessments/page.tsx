'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Field, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';

interface Item { id: string; title: string; status: 'draft' | 'published' | 'closed'; mode: string; dueAt: string | null; course: string; sections: string[]; students: number; submitted: number; teams: boolean }
interface C { id: string; code: string; name: string }
const STATUS: Record<Item['status'], [string, string]> = { draft: ['n', 'Draft'], published: ['g', 'Open'], closed: ['b', 'Closed'] };

/** Faculty assessments across their courses (prototype facultyAssess). */
export default function AssessmentsPage() { return <RoleGate role="faculty"><List /></RoleGate>; }

function List() {
  const router = useRouter();
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const { data, error, loading, reload } = useApi<{ items: Item[] }>('/v1/faculty/assessments');
  const courses = useApi<{ items: C[] }>('/v1/faculty/courses');
  const [create, setCreate] = useState(false);
  async function clone(i: Item) {
    try { const r = await api<{ id: string }>(`/v1/assessments/${i.id}/clone`, json('POST')); toast('Copy created as a draft'); router.push(`/faculty/assessments/${r.id}`); } catch (e) { toast(errText(e)); }
  }
  async function del(i: Item) {
    if (!await confirm(`Delete the draft “${i.title}”?`, 'Delete', true)) return;
    try { await api(`/v1/assessments/${i.id}`, json('DELETE')); toast('Draft deleted'); reload(); } catch (e) { toast(errText(e)); }
  }
  return (
    <main className="wrap">
      <div className="head"><div><h1>Assessments</h1><p className="sub">All your courses this term.</p></div><button className="btn p" onClick={() => setCreate(true)}>+ Create assessment</button></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !data.items.length && <div className="card" data-testid="no-assessments"><b>No assessments yet</b><p className="sub">Create one to get started. You can start from a programme rubric template.</p></div>}
      {data && data.items.length > 0 && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="tbl t2">
            <thead><tr><th>Assessment</th><th>Sections</th><th>Due</th><th>Submitted</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id} data-testid="assessment-row" className={`lb-${STATUS[i.status][0]}`}>
                  <td><Link className="qname" href={`/faculty/assessments/${i.id}`}>{i.title}</Link><div className="ms">{i.course} · {i.mode === 'team' ? 'Team' : 'Individual'}</div></td>
                  <td className="ms">{i.sections.join(', ')} · {i.students} students</td>
                  <td className="ms">{i.dueAt ? new Date(i.dueAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                  <td className="ms" data-testid="submitted-count">{i.status === 'draft' ? '—' : `${i.submitted} ${i.teams ? `team${i.submitted === 1 ? '' : 's'}` : `of ${i.students}`}`}</td>
                  <td><span className={`pill ${STATUS[i.status][0]}`}>{STATUS[i.status][1]}</span></td>
                  <td><div className="acts">
                    {i.status !== 'draft' && <Link className="abtn" href={`/faculty/assessments/${i.id}/results`}>Results</Link>}
                    {i.status !== 'draft' && <Link className="abtn" href={`/faculty/assessments/${i.id}/students`}>Students</Link>}
                    <Link className="abtn" href={`/faculty/assessments/${i.id}`}>{i.status === 'draft' ? 'Continue' : 'Edit'}</Link>
                    <button className="abtn" onClick={() => clone(i)}>Clone</button>
                    {i.status === 'draft' && <button className="abtn del" onClick={() => del(i)}>Delete</button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {create && <CreateModal courses={courses.data?.items ?? []} onClose={() => setCreate(false)} onCreated={(id) => router.push(`/faculty/assessments/${id}`)} />}
      {node}
    </main>
  );
}

function CreateModal({ courses, onClose, onCreated }: { courses: C[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [courseId, setCourseId] = useState(courses[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [doc, setDoc] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api<{ id: string }>('/v1/assessments', json('POST', { courseId, title: title || undefined }));
      if (doc) {
        const fd = new FormData(); fd.append('file', doc);
        const p = await api<{ filled: string[]; check: string[] }>(`/v1/assessments/${r.id}/prefill`, { method: 'POST', body: fd }).catch((x) => { toast(errText(x)); return null; });
        if (p) toast(`Filled ${p.filled.length} sections from ${doc.name}.${p.check.length ? ` Please check: ${p.check.join(', ')}.` : ''}`);
      }
      onCreated(r.id);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <Modal title="Create an assessment" onClose={onClose}>
      <form onSubmit={go} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <Field label="Course" id="cr-course"><select id="cr-course" className="in" value={courseId} onChange={(e) => setCourseId(e.target.value)}>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></Field>
        <div>
          <span className="lbl">Start from a document (quickest)</span>
          <label className="drop" htmlFor="cr-doc" style={{ padding: 14 }}><b>{doc ? doc.name : 'Choose a .docx or .pdf brief'}</b>
            <div className="ms">Our <a className="lnk" href="/templates/projx-assessment-template.docx" download onClick={(e) => e.stopPropagation()}>Word template</a> fills every field. Any other brief: the AI fills what it finds.</div>
            <input id="cr-doc" type="file" className="sr" accept=".docx,.pdf" onChange={(e) => setDoc(e.target.files?.[0] ?? null)} /></label>
        </div>
        <Field label={doc ? 'Title (optional)' : 'Title'} id="cr-title"><input id="cr-title" className="in" required={!doc} minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={doc ? 'Taken from the document' : 'Capstone: final project submission'} /></Field>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={!courseId || busy}>{busy ? (doc ? 'Reading the document…' : 'Creating…') : doc ? 'Create from document' : 'Create draft'}</button></div>
      </form>
    </Modal>
  );
}
