'use client';
import { useState } from 'react';
import { api, API_URL } from '@/lib/api';
import { accessToken } from '@/lib/supabase';
import { Field, Modal, errText } from './ui';

interface Check { rows: number; ready: number; problems: { row: number; name: string; email: string; errors: string[] }[]; imported: boolean; added?: number }

/** Faculty add a batch: download the template, upload it, see row problems, import. Students get a welcome email. */
export function BatchUpload({ courses, onClose, onDone }: { courses: { id: string; code: string; name: string }[]; onClose: () => void; onDone: (n: number) => void }) {
  const [courseId, setCourseId] = useState(courses[0]?.id ?? '');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function send(commit: boolean) {
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const fd = new FormData(); fd.append('file', file); fd.append('courseId', courseId); fd.append('name', name); fd.append('commit', String(commit));
      const r = await api<Check>('/v1/faculty/batches', { method: 'POST', body: fd });
      if (r.imported) onDone(r.added ?? 0); else setCheck(r);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  async function template() {
    const r = await fetch(`${API_URL}/v1/faculty/batches/template`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
    const url = URL.createObjectURL(await r.blob());
    Object.assign(document.createElement('a'), { href: url, download: 'projx-students-template.xlsx' }).click();
    URL.revokeObjectURL(url);
  }
  return (
    <Modal title="Add a batch of students" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p className="sub" style={{ margin: 0 }}>Fill in the ProjX template (name, email, university ID, admission number, gender) and upload it. Each student gets a welcome email to sign in.</p>
        <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={template}>Download the template</button>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <Field label="Course" id="b-course"><select id="b-course" className="in" value={courseId} onChange={(e) => { setCourseId(e.target.value); setCheck(null); }}>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></Field>
        <Field label="Batch name" id="b-name"><input id="b-name" className="in" placeholder="e.g. AI Workshop – January cohort" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <label className="drop" htmlFor="b-file" style={{ padding: 16 }}><b>{file ? file.name : 'Choose the filled-in template'}</b><div className="ms">.xlsx or .csv, up to 10 MB</div>
          <input id="b-file" type="file" className="sr" accept=".xlsx,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setCheck(null); }} /></label>
        {check && (
          <div className="card" style={{ background: 'var(--s2)' }} data-testid="batch-check">
            <b>{check.ready} of {check.rows} students ready</b>
            {check.problems.length > 0 && <><p className="ms" style={{ margin: '4px 0' }}>These rows will be skipped. Fix them in the file and upload again, or import the rest now.</p>
              {check.problems.slice(0, 20).map((p) => <div key={p.row} className="ms">Row {p.row}{p.name ? ` (${p.name})` : ''}: {p.errors.join('; ')}</div>)}</>}
          </div>
        )}
        <div className="acts">
          <button className="btn" onClick={onClose}>Cancel</button>
          {!check ? <button className="btn p" disabled={busy || !file || name.trim().length < 2} onClick={() => send(false)}>{busy ? 'Checking…' : 'Check file'}</button>
            : <button className="btn p" disabled={busy || !check.ready} onClick={() => send(true)}>{busy ? 'Adding students…' : `Add ${check.ready} students`}</button>}
        </div>
      </div>
    </Modal>
  );
}
