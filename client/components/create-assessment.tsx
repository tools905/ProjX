'use client';
import { useState } from 'react';
import { Field, Modal, errText, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { json } from '@/lib/hooks';

interface C { id: string; code: string; name: string }

/** Create an assessment, optionally pre-filled from a brief. Used on Overview (per course) and Assessments. */
export function CreateModal({ courses, initial, onClose, onCreated }: { courses: C[]; initial?: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [courseId, setCourseId] = useState(initial ?? courses[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [docs, setDocs] = useState<File[]>([]);
  const doc = docs[0] ?? null;
  const names = docs.map((d) => d.name).join(', ');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api<{ id: string }>('/v1/assessments', json('POST', { courseId, title: title || undefined }));
      if (doc) {
        const fd = new FormData(); for (const d of docs) fd.append('files', d);
        const p = await api<{ filled: string[]; check: string[]; via?: string; aiError?: string | null; unread?: string[]; warnings?: string[]; students?: number }>(`/v1/assessments/${r.id}/prefill`, { method: 'POST', body: fd }).catch((x) => { toast(errText(x)); return null; });
        if (p) toast(p.via === 'text'
          ? `The AI couldn’t read ${names} this time, so its text was added as the brief and as guidelines. Fill the rest in the builder.`
          : `Filled ${p.filled.length} sections from ${names}.${p.check.length ? ` Please check: ${p.check.join(', ')}.` : ''}${p.unread?.length ? ` Couldn’t read: ${p.unread.join(', ')}.` : ''}${p.students != null ? ` ${p.students} students from the roster.` : ''}${p.warnings?.length ? ` ${p.warnings.join(' ')}` : ''}`);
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
          <label className="drop" htmlFor="cr-doc" style={{ padding: 14 }}><b>{docs.length ? `${docs.length} document${docs.length > 1 ? 's' : ''} added · add more` : 'Choose documents: brief, rubric sheet (.pdf, .docx, .xlsx)'}</b>
            <div className="ms">Add the brief and any rubric or marking sheet; the AI reads them together. Our <a className="lnk" href="/templates/projx-assessment-template.docx" download onClick={(e) => e.stopPropagation()}>Word template</a> fills every field.</div>
            <input id="cr-doc" type="file" multiple className="sr" accept=".docx,.pdf,.xlsx" onChange={(e) => { const add = Array.from(e.target.files ?? []); setDocs((d) => [...d, ...add.filter((f) => !d.some((x) => x.name === f.name))].slice(0, 6)); e.target.value = ''; }} /></label>
          {docs.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }} data-testid="doc-list">
            {docs.map((d) => <div key={d.name} className="lrow" style={{ padding: '4px 0' }}><span style={{ flex: 1 }}>{d.name} <span className="ms">{Math.max(1, Math.round(d.size / 1024))} KB</span></span>
              <button type="button" className="abtn icon" aria-label={`Remove ${d.name}`} onClick={() => setDocs((x) => x.filter((y) => y !== d))}>✕</button></div>)}
          </div>}
        </div>
        <Field label={doc ? 'Title (optional)' : 'Title'} id="cr-title"><input id="cr-title" className="in" required={!doc} minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={doc ? 'Taken from the document' : 'Capstone: final project submission'} /></Field>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={!courseId || busy}>{busy ? (doc ? `Reading ${docs.length > 1 ? 'the documents' : 'the document'} (up to 30 s)…` : 'Creating…') : doc ? (docs.length > 1 ? 'Create from documents' : 'Create from document') : 'Create draft'}</button></div>
      </form>
    </Modal>
  );
}
