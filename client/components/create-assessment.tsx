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
        const p = await api<{ filled: string[]; check: string[]; via?: string; aiError?: string | null }>(`/v1/assessments/${r.id}/prefill`, { method: 'POST', body: fd }).catch((x) => { toast(errText(x)); return null; });
        if (p) toast(p.via === 'text'
          ? `The AI couldn’t read ${doc.name} this time, so its text was added as the brief and as guidelines. Fill the rest in the builder.`
          : `Filled ${p.filled.length} sections from ${doc.name}.${p.check.length ? ` Please check: ${p.check.join(', ')}.` : ''}`);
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
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={!courseId || busy}>{busy ? (doc ? 'Reading the document (up to 30 s)…' : 'Creating…') : doc ? 'Create from document' : 'Create draft'}</button></div>
      </form>
    </Modal>
  );
}
