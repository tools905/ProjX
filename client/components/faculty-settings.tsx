'use client';
import { OUTCOMES_ENABLED } from '@projx/shared';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { BatchUpload } from './batch-upload';
import { Icon, projectIcon } from './icons';
import { CoEditor } from './co-editor';
import { ErrorCard, Field, Loading, Modal, errText, useToast } from './ui';

/** A course as GET /v1/faculty/courses/manage returns it: archived ones too, with what a delete would remove. */
export interface ManagedCourse {
  id: string; code: string; name: string; credits: number; term: string; archivedAt: string | null; canConfigure: boolean;
  sections: { name: string; batch: string | null; students: number }[]; students: number; outcomes: number;
  assessments: { total: number; live: number; published: number; submissions: number };
}
export const useManagedCourses = () => useApi<{ items: ManagedCourse[] }>('/v1/faculty/courses/manage');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ================= Courses (F-PROG-12) =================
export function CoursesTab({ courses, go }: { courses: ReturnType<typeof useManagedCourses>; go: (tab: 'outcomes' | 'students', course: string) => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = courses;
  const [edit, setEdit] = useState<ManagedCourse | null>(null);
  const [remove, setRemove] = useState<ManagedCourse | null>(null);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;
  const active = data.items.filter((c) => !c.archivedAt);
  const archived = data.items.filter((c) => c.archivedAt);
  async function restore(c: ManagedCourse) {
    try { await api(`/v1/faculty/courses/${c.id}/restore`, json('POST')); toast(`${c.code} restored`); reload(); } catch (e) { toast(errText(e)); }
  }
  return (
    <div className="dcol">
      <p className="ms" style={{ margin: 0, color: 'var(--ink2)' }}>The courses you teach this term. Your programme office adds new courses and assigns them to you.</p>
      {!active.length && <div className="card" data-testid="no-courses"><b>No active courses</b><p className="sub">{archived.length ? 'All your courses are archived. Restore one below.' : 'Your programme office has not assigned you a course this term.'}</p></div>}
      {active.map((c, i) => (
        <section key={c.id} className="xcc rise" data-testid="settings-course" style={{ animationDelay: `${Math.min(i, 6) * 50}ms` }}>
          <span className="sq"><Icon n={projectIcon(c.id)} s={24} /></span>
          <div>
            <span className="eye">{c.term} · {plural(c.credits, 'credit')}</span>
            <h2>{c.code} {c.name}</h2>
            <span className="xmeta">
              <span><Icon n="people" s={15} />{plural(c.students, 'student')}</span><i>·</i>
              <span><Icon n="doc" s={15} />{plural(c.assessments.total, 'assessment')}</span>
              {OUTCOMES_ENABLED && <><i>·</i><span><Icon n="target" s={15} />{c.outcomes ? plural(c.outcomes, 'outcome') : 'No outcomes yet'}</span></>}
            </span>
            {!c.canConfigure && <p className="ms" style={{ margin: '6px 0 0' }}>Only the course owner can edit, archive or delete this course.</p>}
          </div>
          <div className="acts2">
            <button className="btn" onClick={() => go('outcomes', c.id)}>{c.outcomes ? 'Outcomes' : 'Set up outcomes'}</button>
            <button className="btn" onClick={() => go('students', c.id)}>Students</button>
            {c.canConfigure && <button className="btn" onClick={() => setEdit(c)}>Edit</button>}
            {c.canConfigure && <button className="xib" aria-label="Archive or delete" title="Archive or delete" onClick={() => setRemove(c)}><Icon n="dots" s={18} /></button>}
          </div>
        </section>
      ))}
      {archived.length > 0 && (
        <section className="dcol" style={{ marginTop: 8 }}>
          <h2>Archived</h2>
          <p className="sub" style={{ margin: 0 }}>Hidden from your dashboard, assessments and reports. Everything is kept; restore a course to work on it again.</p>
          <div className="card" style={{ padding: 0 }}>{archived.map((c) => (
            <div key={c.id} className="lrow" data-testid="archived-course" style={{ padding: '12px 18px' }}>
              <span style={{ flex: 1 }}><b>{c.code} {c.name}</b><div className="ms">Archived {new Date(c.archivedAt!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {plural(c.students, 'student')} · {plural(c.assessments.total, 'assessment')}</div></span>
              {c.canConfigure && <><button className="abtn" onClick={() => restore(c)}>Restore</button><button className="abtn del" onClick={() => setRemove(c)}>Delete permanently</button></>}
            </div>
          ))}</div>
        </section>
      )}
      {edit && <EditCourse c={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); toast('Course saved'); reload(); }} />}
      {remove && <RemoveCourse c={remove} onClose={() => setRemove(null)} onDone={(m) => { setRemove(null); toast(m); reload(); }} />}
    </div>
  );
}

function EditCourse({ c, onClose, onDone }: { c: ManagedCourse; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(c.name);
  const [credits, setCredits] = useState(c.credits);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api(`/v1/faculty/courses/${c.id}`, json('PATCH', { name, credits })); onDone(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Edit ${c.code}`} onClose={onClose}>
      <form onSubmit={save} className="dcol">
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <Field label="Course code" id="ec-code" hint="Ask your programme office to change the code or sections."><input id="ec-code" className="in" value={c.code} disabled /></Field>
        <Field label="Name" id="ec-name"><input id="ec-name" className="in" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Credits" id="ec-credits"><input id="ec-credits" className="in" type="number" min={1} max={10} value={credits} onChange={(e) => setCredits(Number(e.target.value))} /></Field>
        <div className="acts"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={busy || name.trim().length < 2}>Save</button></div>
      </form>
    </Modal>
  );
}

/** Faculty choose: archive (kept, can be restored) or delete permanently (type the code to confirm). */
function RemoveCourse({ c, onClose, onDone }: { c: ManagedCourse; onClose: () => void; onDone: (msg: string) => void }) {
  const [mode, setMode] = useState<'archive' | 'delete'>(c.archivedAt ? 'delete' : 'archive');
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const a = c.assessments;
  async function go() {
    setErr(''); setBusy(true);
    try {
      if (mode === 'archive') { await api(`/v1/faculty/courses/${c.id}/archive`, json('POST')); onDone(`${c.code} archived`); }
      else { await api(`/v1/faculty/courses/${c.id}`, json('DELETE', { confirm: typed })); onDone(`${c.code} deleted permanently`); }
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <Modal title={c.archivedAt ? `Delete ${c.code} permanently` : `Archive or delete ${c.code}`} onClose={onClose}>
      <div className="dcol">
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        {!c.archivedAt && (
          <label className={`choice ${mode === 'archive' ? 'on' : ''}`}>
            <input type="radio" name="rm" checked={mode === 'archive'} onChange={() => setMode('archive')} />
            <span><b>Archive</b> <span className="pill g">Recommended</span>
              <span className="ms" style={{ display: 'block' }}>Hide it from your dashboard, assessments and reports. Students keep their results; marks, grievances and the audit trail are kept. You can restore it at any time.</span></span>
          </label>
        )}
        <label className={`choice ${mode === 'delete' ? 'on danger' : ''}`}>
          <input type="radio" name="rm" checked={mode === 'delete'} onChange={() => setMode('delete')} />
          <span><b>Delete permanently</b>
            <span className="ms" style={{ display: 'block' }}>Removes the course and everything in it. This cannot be undone.</span></span>
        </label>
        {mode === 'delete' && (
          <div className="banner warn" role="alert" data-testid="delete-impact"><span>
            This deletes {plural(c.students, 'student enrolment')} in {plural(c.sections.length, 'section')}, {plural(c.outcomes, 'course outcome')}, {plural(a.total, 'assessment')}
            {a.submissions ? `, ${plural(a.submissions, 'submission')} with their AI marks and grievances` : ''}.
            {a.published > 0 && <> <b>{plural(a.published, 'assessment')} already published results to students; those results will disappear for them.</b></>} Student accounts are not deleted.
          </span></div>
        )}
        {mode === 'delete' && <Field label={`Type ${c.code} to confirm`} id="rm-code"><input id="rm-code" className="in" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>}
        <div className="acts">
          <button className="btn" onClick={onClose}>Cancel</button>
          {mode === 'archive'
            ? <button className="btn p" disabled={busy} onClick={go}>{busy ? 'Archiving…' : 'Archive course'}</button>
            : <button className="btn dfill" disabled={busy || typed.trim().toUpperCase() !== c.code.toUpperCase()} onClick={go}>{busy ? 'Deleting…' : 'Delete permanently'}</button>}
        </div>
      </div>
    </Modal>
  );
}

// ================= Outcomes (F-PROG-04, F-PROG-12) =================
export function OutcomesPanel({ course }: { course: ManagedCourse }) {
  return (
    <div className="dcol">
      <p className="sub" style={{ margin: 0 }}>What students in {course.code} should be able to do, and, optionally, what share (%) of each outcome goes to each programme outcome. Saved outcomes are live straight away and can be picked on each rubric criterion.</p>
      <CoEditor key={course.id} courseId={course.id} />
    </div>
  );
}

// ================= Students =================
export function StudentsPanel({ course, all, reload }: { course: ManagedCourse; all: ManagedCourse[]; reload: () => void }) {
  const toast = useToast();
  const [upload, setUpload] = useState(false);
  return (
    <div className="dcol">
      <div className="ch"><p className="sub" style={{ margin: 0 }}>Sections of {course.code} and how many students are in each. Add a batch from the ProjX Excel template; each student gets a welcome email.</p>
        <button className="btn p" onClick={() => setUpload(true)}>+ Add a batch</button></div>
      <div className="card" style={{ padding: 0 }}>
        {!course.sections.length && <div className="lrow" style={{ padding: '12px 18px' }}><span className="sub">No sections yet.</span></div>}
        {course.sections.map((s) => (
          <div key={s.name} className="lrow" style={{ padding: '12px 18px' }} data-testid="section-row">
            <span style={{ flex: 1 }}><b>{s.name}</b>{s.batch && <div className="ms">{s.batch}</div>}</span>
            <b className="mono">{s.students}</b><span className="ms">students</span>
          </div>
        ))}
      </div>
      <Link className="ms" href={`/faculty/reports?tab=students&course=${course.id}`}>See every student’s marks →</Link>
      {upload && <BatchUpload courses={[course, ...all.filter((c) => c.id !== course.id && !c.archivedAt)]} onClose={() => setUpload(false)} onDone={(n) => { setUpload(false); toast(`${n} students added and emailed`); reload(); }} />}
    </div>
  );
}
