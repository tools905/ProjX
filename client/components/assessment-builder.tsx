'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { autoOutcomes, type VivaConfig, OUTCOMES_ENABLED, VIVA_DIFFICULTY, VIVA_DIFFICULTY_LABEL, VIVA_FOCUS, VIVA_FOCUS_LABEL } from '@projx/shared';
import { api, ApiFailure } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { DeliverablesEditor, type Item as Deliverable } from './deliverables-editor';
import { Suggest, useSuggestions } from './suggest';
import { ErrorCard, Field, Info, Loading, Modal, errText, useToast } from './ui';

interface Level { label: string; points: number; descriptor: string }
interface Crit { name: string; description: string; marks: number; weightPct: number; courseOutcomeId: string | null; levels: Level[] | null; guide?: Record<string, string> }
interface A {
  id: string; title: string; kind: 'capstone' | 'code' | 'report'; mode: 'individual' | 'team'; teamMin: number | null; teamMax: number | null; teamLockAt: string | null;
  opensAt: string | null; dueAt: string | null; latePolicy: { allowed: boolean; graceDays: number; penaltyPctPerDay: number } | null; brief: string; weightPct: number | null;
  status: 'draft' | 'published' | 'closed'; viva: VivaConfig; revisions: number;
  course: { id: string; code: string; name: string }; term: { startsOn: string; endsOn: string };
  sections: { id: string; name: string; students: number; chosen: boolean }[]; criteria: (Crit & { id: string })[]; totalMarks: number;
  cos: { id: string; code: string; statement: string; status: string; pos: { code: string; weightPct: number }[] }[];
  templates: { id: string; name: string; criteria: { name: string; marks: number; description: string }[] }[];
  exclusions: { id: string; name: string; size: number; sha256: string }[];
  policy: { lateDefault: { allowed: boolean; graceDays: number; penaltyPctPerDay: number }; languages: string[] };
  issues: { step: 0 | 1 | 2 | 3; message: string }[];
  deliverables: Deliverable[]; crossSectionTeams: boolean; autoNudges: boolean;
  understanding: Record<string, string>; similarityThreshold: number; similarityPenaltyPct: number;
}
const TEAM_SIZES = [1, 2, 3, 4, 5, 6, 7, 8];
/** Where each publish-checklist item is fixed on the one-screen builder. */
const SECTION: Record<number, string> = { 0: 'Documents', 1: 'Who and when', 2: 'Rubric', 3: 'Publish' };
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

/** One-screen assessment builder (5 Dec 2026): documents, who and when, rubric, publish. Fields autosave; publishing never blocks. */
export function AssessmentBuilder({ id }: { id: string }) {
  const toast = useToast();
  const router = useRouter();
  const { data, error, loading, reload, setData } = useApi<A>(`/v1/assessments/${id}`);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [err, setErr] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<Record<string, unknown>>({});
  const flushRef = useRef<(keepalive?: boolean) => Promise<unknown>>(async () => {});
  const inflight = useRef<Promise<unknown>>(Promise.resolve());
  const count = useRef(0); // saves in flight
  const beforeLeave = useRef<() => Promise<unknown>>(async () => {}); // set by the Rubric step (saves unsaved criteria)
  // Never lose the last keystrokes: send pending changes when leaving the page.
  useEffect(() => {
    const leave = () => { flushRef.current(true); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);
  const [filling, setFilling] = useState(false);
  /** One or more documents (e.g. the guidelines PDF and the rubric spreadsheet) fill the draft together. */
  async function fillFrom(list: File[]) {
    setFilling(true);
    try {
      const fd = new FormData(); list.forEach((f) => fd.append('files', f));
      const r = await api<{ filled: string[]; check: string[]; via: string; warnings?: string[]; students?: number }>(`/v1/assessments/${id}/prefill`, { method: 'POST', body: fd });
      await reload();
      toast(r.via === 'text' ? `Read ${list.map((f) => f.name).join(', ')}: ${r.filled.filter((x) => x !== 'Brief').join(', ') || 'the text'} filled in. Please fill the rest.` : `Filled ${r.filled.length} sections from ${list.map((f) => f.name).join(', ')}.${r.check.length ? ` Please check: ${r.check.join(', ')}.` : ''}${r.students != null ? ` ${r.students} students from the roster.` : ''}${r.warnings?.length ? ` ${r.warnings.join(' ')}` : ''}`);
    } catch (e) { toast(errText(e)); } finally { setFilling(false); }
  }
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorCard error={error} retry={reload} />;
  const a = data;
  const live = a.status !== 'draft';

  /** Debounced autosave for step 1 fields. Shows "Saving…" while anything is unsent. */
  const flush = async (keepalive = false) => {
    clearTimeout(timer.current);
    const body = pending.current; pending.current = {};
    if (!Object.keys(body).length) return inflight.current;
    setSaving('saving');
    const run = (async () => { try { const d = await api<A>(`/v1/assessments/${id}`, { ...json('PATCH', body), keepalive }); setData((cur) => ({ ...d, ...(cur ? Object.fromEntries(Object.keys(pending.current).map((k) => [k, (cur as unknown as Record<string, unknown>)[k]])) : {}) }) as A); setErr(''); }
    catch (e) { setSaving('error'); setErr(errText(e)); throw e; } })();
    inflight.current = run.catch(() => undefined).finally(() => {
      count.current -= 1;
      if (count.current === 0 && !Object.keys(pending.current).length) setSaving((x) => (x === 'error' ? x : 'saved'));
    });
    count.current += 1;
    return inflight.current;
  };
  flushRef.current = flush;
  const patch = (fields: Record<string, unknown>, now = false) => {
    setData((cur) => {
      const base = cur ?? a;
      return { ...base, ...fields, sections: fields.sectionIds ? base.sections.map((s) => ({ ...s, chosen: (fields.sectionIds as string[]).includes(s.id) })) : base.sections } as A;
    });
    Object.assign(pending.current, fields);
    setSaving('saving');
    clearTimeout(timer.current);
    if (now) flush(); else timer.current = setTimeout(() => flush(), 600);
  };

  return (
    <main className="wrap">
      <div className="head">
        <div><h1>{live ? a.title : a.title || 'Create an assessment'}</h1><p className="sub">{a.course.code} {a.course.name} · {a.sections.filter((s) => s.chosen).reduce((n, s) => n + s.students, 0)} students{live ? ' · Published' : ''}</p></div>
        <span className="sub" role="status" data-testid="save-state">{saving === 'saving' ? 'Saving…' : saving === 'saved' ? 'Draft saved' : saving === 'error' ? 'Not saved' : ''}</span>
      </div>
      {/* One screen (5 Dec 2026): documents, who and when, rubric, publish. Rarely used fields sit under "More options". */}
      <div style={{ maxWidth: 820, margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="documents">
          <div className="ch"><h2 style={{ margin: 0 }}>1. Documents</h2><span className="ms">The AI marks every project against these and your rubric</span></div>
          {!live && <label className="drop" htmlFor="fill-doc" style={{ padding: 20 }}>
            <b>{filling ? 'Reading your documents…' : 'Drop the project brief / guidelines and the rubric sheet'}</b>
            <div className="sub">PDF, Word or Excel, several at once. We fill the title, brief and rubric for you; the rubric comes straight from the sheet.</div>
            <input id="fill-doc" type="file" className="sr" multiple accept=".docx,.pdf,.xlsx" disabled={filling} onChange={(e) => { const l = [...(e.target.files ?? [])]; if (l.length) fillFrom(l); e.target.value = ''; }} />
          </label>}
          <div className="grid g2">
            <Doc a={a} live={live} reload={reload} kind="guidelines" label="Project guidelines" hint="Project ideas, minimum requirements, what the demo should show." />
            <Doc a={a} live={live} reload={reload} kind="syllabus" label="Course syllabus (optional)" hint="Units and topics the course teaches." />
          </div>
        </section>
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 style={{ margin: 0 }}>2. Who and when</h2>
          <Basics a={a} live={live} patch={patch} reload={reload} onSaved={(d: A & { flagged?: number }) => { setData(d); if (d.flagged) toast(`${d.flagged} submission${d.flagged > 1 ? 's' : ''} need an update. Those students were emailed.`); }} />
        </section>
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 style={{ margin: 0 }}>3. Rubric</h2>
          <Rubric a={a} live={live} register={(fn) => { beforeLeave.current = fn; }} onSaved={(d) => { setData(d); toast(live ? 'Rubric updated and change recorded' : 'Rubric saved'); }} />
        </section>
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 style={{ margin: 0 }}>4. Publish</h2>
          <VivaSettings a={a} live={live} onSaved={(d) => { setData(d); toast('Viva settings saved'); }} />
          <PublishStep a={a} live={live} beforePublish={async () => { await flush(); await inflight.current; await beforeLeave.current(); }}
            onPublished={(n, failed) => { toast(`Published. ${n} student${n === 1 ? '' : 's'} notified.${failed ? ` ${failed} email${failed === 1 ? '' : 's'} could not be sent.` : ''}`); router.push('/faculty/assessments'); }} />
          <div className="cardfoot" style={{ marginTop: 0 }}>
            <button className="btn" onClick={async () => { await flush(); await inflight.current; await beforeLeave.current(); router.push('/faculty/assessments'); }}>{live ? 'Done' : 'Save and close'}</button>
          </div>
        </section>
      </div>
    </main>
  );
}

// ---------------- Step 1 ----------------
function Basics({ a, live, patch, reload, onSaved }: { a: A; live: boolean; patch: (f: Record<string, unknown>, now?: boolean) => void; reload: () => void; onSaved: (d: A & { flagged?: number }) => void }) {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const sug = useSuggestions(a.id, [a.mode, a.brief.length > 80]);
  const lp = a.latePolicy;
  const lateValue = !lp ? 'default' : !lp.allowed ? 'none' : `${lp.graceDays}-${lp.penaltyPctPerDay}`;
  const d = a.policy.lateDefault;
  async function upload(f: File) {
    setUploading(true);
    try { const fd = new FormData(); fd.append('file', f); await api(`/v1/assessments/${a.id}/exclusions`, { method: 'POST', body: fd }); reload(); toast(`${f.name} will be ignored by the similarity check`); }
    catch (e) { toast(errText(e)); } finally { setUploading(false); }
  }
  async function delFile(fid: string) { try { await api(`/v1/assessments/${a.id}/exclusions/${fid}`, json('DELETE')); reload(); } catch (e) { toast(errText(e)); } }
  return (
    <>
      <Field label="Title" id="ti"><input id="ti" className="in" value={a.title} disabled={live} onChange={(e) => patch({ title: e.target.value })} /></Field>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="lbl">Who submits?</legend>
        <div className="grid g2">
          {([['individual', 'Individual', 'Each student submits their own work'], ['team', 'Team', 'Students form teams; each member claims the parts they built']] as const).map(([v, t, s]) => (
            <button key={v} type="button" className={`kc radioc ${a.mode === v ? 'on' : ''}`} aria-pressed={a.mode === v} disabled={live} onClick={() => patch({ mode: v }, true)}>
              <span className="rdot" /><span><b>{t}</b><br /><span className="ms">{s}</span></span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="lbl">Student batch</legend>
        {!live && <div className="ms" style={{ display: 'flex', gap: 12, marginBottom: 6 }}>
          <span style={{ flex: 1 }}>{a.sections.some((x) => x.chosen) ? `${a.sections.filter((x) => x.chosen).reduce((n, x) => n + x.students, 0)} students will get this.` : 'Pick who gets this assessment.'}</span>
          <button type="button" className="lnk" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => patch({ sectionIds: a.sections.map((x) => x.id) }, true)}>All</button>
          <button type="button" className="lnk" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => patch({ sectionIds: [] }, true)}>None</button>
        </div>}
        {(() => {
          const ids = a.sections.filter((x) => x.chosen).map((x) => x.id);
          const chosen = a.sections.filter((x) => x.chosen);
          return (
            <details className="bdrop" data-testid="batch-select">
              <summary className="in" aria-label="Choose student batches">{chosen.length ? chosen.map((x) => x.name).join(', ') : 'Select student batches'}</summary>
              <div className="bmenu" role="listbox" aria-multiselectable="true">
                {!a.sections.length && <span className="ms" style={{ padding: 8, display: 'block' }}>No batches yet. Add one from the dashboard.</span>}
                {a.sections.map((s) => (
                  <label key={s.id}><input type="checkbox" disabled={live} checked={s.chosen}
                    onChange={() => patch({ sectionIds: s.chosen ? ids.filter((x) => x !== s.id) : [...ids, s.id] }, true)} />
                    <span style={{ flex: 1 }}>{s.name}</span><span className="ms mono">{s.students} students</span></label>
                ))}
              </div>
            </details>
          );
        })()}
      </fieldset>
      {a.mode === 'team' && (
        <div className="grid g2">
          <Field label="Team lock date" id="tl"><input id="tl" className="in" type="datetime-local" value={toLocal(a.teamLockAt)} onChange={(e) => patch({ teamLockAt: fromLocal(e.target.value) })} /></Field>
          <Field label="Team size (members per team)" id="tsz">
            <select id="tsz" className="in" disabled={live} value={a.teamMax ?? 4} onChange={(e) => patch({ teamMax: Number(e.target.value) }, true)}>
              {TEAM_SIZES.filter((n) => n > 1).map((n) => <option key={n} value={n}>{n} members</option>)}
            </select>
            {!live && <Suggest s={sug.teamSize} current={a.teamMax} show={(v) => `${v} members`} onUse={(v) => patch({ teamMax: Number(v) }, true)} />}
          </Field>
          <label className="tog" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={a.crossSectionTeams} disabled={live && a.status !== 'published'} onChange={(e) => patch({ crossSectionTeams: e.target.checked }, true)} /><span />Students can team up with classmates from other sections</label>
        </div>
      )}
      <div className="grid g2">
        <Field label="Opens (empty = when you publish)" id="op"><input id="op" className="in" type="datetime-local" value={toLocal(a.opensAt)} onChange={(e) => patch({ opensAt: fromLocal(e.target.value) })} /></Field>
        <Field label="Due (required)" id="du"><input id="du" className="in" type="datetime-local" value={toLocal(a.dueAt)} onChange={(e) => patch({ dueAt: fromLocal(e.target.value) })} /></Field>
      </div>
      <details className="more" data-testid="more-options">
        <summary className="lbl" style={{ cursor: 'pointer' }}>More options: brief, what to submit, late policy, weight, starter files</summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 12 }}>
      <p className="ms" style={{ margin: 0 }}>Term runs {a.term.startsOn} to {a.term.endsOn}.</p>
      <div className="grid g2">
        <Field label="Assessment type" id="aty"><select id="aty" className="in" value={a.kind} disabled={live} onChange={(e) => patch({ kind: e.target.value }, true)}><option value="capstone">Project</option><option value="report">Report or case study</option><option value="code">Code</option></select></Field>
        <Field label="Late policy" id="lp">
          <select id="lp" className="in" value={lateValue} disabled={live} onChange={(e) => {
            const v = e.target.value;
            patch({ latePolicy: v === 'default' ? null : v === 'none' ? { allowed: false, graceDays: 0, penaltyPctPerDay: 0 } : { allowed: true, graceDays: Number(v.split('-')[0]), penaltyPctPerDay: Number(v.split('-')[1]) } }, true);
          }}>
            <option value="default">Programme default · {d.allowed ? `${d.graceDays} days, ${d.penaltyPctPerDay}% a day` : 'no late work'}</option>
            <option value="none">No late submissions</option>
            <option value="1-20">1 day, 20% penalty</option>
            <option value="3-10">3 days, 10% a day</option>
            {!['default', 'none', '1-20', '3-10'].includes(lateValue) && lp && <option value={lateValue}>{lp.graceDays} day{lp.graceDays === 1 ? '' : 's'}, {lp.penaltyPctPerDay}% a day</option>}
          </select>
          {!live && <Suggest s={sug.latePolicy} current={a.latePolicy} show={(v) => { const x = v as { allowed: boolean; graceDays: number; penaltyPctPerDay: number }; return x.allowed ? `${x.graceDays} days, ${x.penaltyPctPerDay}% a day` : 'no late work'; }} onUse={(v) => patch({ latePolicy: v }, true)} />}
        </Field>
      </div>
      <Field label="Weight in final grade" id="wt"><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input id="wt" className="in mono" type="number" min={1} max={100} value={a.weightPct ?? ''} onChange={(e) => patch({ weightPct: e.target.value ? Number(e.target.value) : null })} /><span className="ms">%</span></div>
        <Suggest s={sug.weightPct} current={a.weightPct} show={(v) => `${v}%`} onUse={(v) => patch({ weightPct: v }, true)} /></Field>
      <Field label="Brief for students" id="br"><textarea id="br" className="in" rows={4} value={a.brief} onChange={(e) => patch({ brief: e.target.value })} placeholder="What students should build, and what to submit." /></Field>
      <DeliverablesEditor<A> assessmentId={a.id} items={a.deliverables} live={live} onSaved={onSaved} />
      <div>
        <span className="lbl">Starter code or templates to exclude from similarity</span>
        <label className="drop" htmlFor="excl" style={{ padding: 18 }}>
          <b>{uploading ? 'Uploading…' : 'Drop files you gave students'}</b><div className="sub">Starter code, report template, datasets · up to 50 MB each</div>
          <input id="excl" type="file" className="sr" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
        </label>
        {a.exclusions.map((f) => (
          <div key={f.id} className="lrow" data-testid="exclusion" style={{ padding: '8px 0' }}><span style={{ flex: 1 }}>{f.name} <span className="ms mono">{(f.size / 1024).toFixed(0)} KB · {f.sha256}</span></span><button className="abtn del" onClick={() => delFile(f.id)}>Remove</button></div>
        ))}
      </div>
        </div>
      </details>
    </>
  );
}

/**
 * A document the AI marks against (project guidelines or syllabus: PDF, Word or Excel). Its text joins the source of
 * truth with the rubric, so the AI reads it for every project and criterion.
 */
function Doc({ a, live, reload, kind, label, hint }: { a: A; live: boolean; reload: () => void; kind: 'guidelines' | 'syllabus'; label: string; hint: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const text = a.understanding[kind], name = a.understanding[`${kind}File`];
  async function up(f: File) {
    setBusy(true);
    try { const fd = new FormData(); fd.append('file', f); const r = await api<{ chars: number }>(`/v1/assessments/${a.id}/${kind}`, { method: 'POST', body: fd }); toast(`Read ${f.name}: ${Math.round(r.chars / 100) / 10}k characters.`); reload(); }
    catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  async function drop() { try { await api(`/v1/assessments/${a.id}/${kind}`, json('DELETE')); toast(`${label} removed`); reload(); } catch (e) { toast(errText(e)); } }
  return (
    <div data-testid={`doc-${kind}`}>
      <span className="lbl">{label}</span>
      {text ? (
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="ch"><span><b>{name ?? label}</b> <span className="ms">· {Math.round(text.length / 100) / 10}k characters read</span></span>
            <span className="acts" style={{ margin: 0 }}><button className="abtn" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show text'}</button>{!live && <button className="abtn del" onClick={drop}>Remove</button>}</span></div>
          <div className={`reveal ${open ? 'open' : ''}`}><div><pre className="ms" style={{ whiteSpace: 'pre-wrap', maxHeight: 280, overflow: 'auto', margin: 0, background: 'var(--s2)', padding: 12, borderRadius: 8 }}>{text}</pre></div></div>
        </div>
      ) : live ? <p className="ms" style={{ margin: 0 }}>Not uploaded.</p> : (
        <label className="drop" htmlFor={`doc-${kind}`} style={{ padding: 16 }}>
          <b>{busy ? 'Reading…' : `Upload the ${label.toLowerCase()}`}</b>
          <div className="sub">{hint} PDF, Word or Excel.</div>
          <input id={`doc-${kind}`} type="file" className="sr" accept=".pdf,.docx,.xlsx" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) up(f); e.target.value = ''; }} />
        </label>
      )}
    </div>
  );
}

// ---------------- Step 2 ----------------
const r2 = (n: number) => Math.round(n * 100) / 100;
/**
 * Weightage-based rubric (4 Dec 2026): total marks, then each criterion's weightage (%) and the course outcome it
 * assesses. Weightages add up to 100; marks per criterion follow. The PO weightages each criterion carries are shown.
 */
function Rubric({ a, live, onSaved, register }: { a: A; live: boolean; onSaved: (d: A) => void; register: (fn: () => Promise<unknown>) => void }) {
  // The course's outcomes are mapped to criteria automatically (best match by wording); faculty can change any of them.
  const approved = a.cos.filter((c) => c.status === 'approved');
  const fromA = () => autoOutcomes(a.criteria.map(({ name, description, marks, weightPct, courseOutcomeId, levels }) => ({ name, description, marks, weightPct, courseOutcomeId, levels })), approved);
  const [rows, setRows] = useState<Crit[]>(fromA);
  const autoIds = new Set(rows.map((r, i) => (a.criteria[i] && !a.criteria[i]!.courseOutcomeId && r.courseOutcomeId ? i : -1)));
  const [totalMarks, setTotalMarks] = useState<number>(a.totalMarks || 100);
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [openLevels, setOpenLevels] = useState<number | null>(null);
  useEffect(() => {
    if (dirty) return;
    const next = fromA(); setRows(next); setTotalMarks(a.totalMarks || 100);
    if (!live && next.some((r, i) => r.courseOutcomeId !== (a.criteria[i]?.courseOutcomeId ?? null))) setDirty(true); // auto-mapped: save it
  }, [a, dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  const weightSum = useMemo(() => r2(rows.reduce((s, r) => s + (Number(r.weightPct) || 0), 0)), [rows]);
  const ok = Math.abs(weightSum - 100) < 0.05 && totalMarks >= 1 && totalMarks <= 100 && rows.every((r) => r.name.trim() && r.weightPct > 0);
  // Drafts: unsaved rubric changes are saved when leaving the step (no lost work). Published rubrics still need a reason.
  useEffect(() => {
    register(async () => { if (dirty && !live && ok) await save(); });
    return () => register(async () => {});
  });
  const co = (id: string | null) => a.cos.find((c) => c.id === id);
  const set = (i: number, p: Partial<Crit>) => { setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r))); setDirty(true); };
  /** Templates and documents give marks; they become weightages of their own total. */
  const fromMarks = (list: { name: string; description: string; marks: number }[], cos: (i: number) => string | null) => {
    const sum = list.reduce((n, c) => n + c.marks, 0) || 1;
    setTotalMarks(r2(sum) <= 100 ? r2(sum) : 100);
    setRows(autoOutcomes(list.map((c, i) => ({ name: c.name, description: c.description, marks: c.marks, weightPct: r2((c.marks / sum) * 100), courseOutcomeId: cos(i), levels: null })), approved));
    setDirty(true);
  };
  const useTemplate = (tid: string) => {
    const t = a.templates.find((x) => x.id === tid); if (!t) return;
    fromMarks(t.criteria, () => null);
  };
  const spread = () => { const w = r2(100 / rows.length); setRows(rows.map((r, i) => ({ ...r, weightPct: i === rows.length - 1 ? r2(100 - w * (rows.length - 1)) : w }))); setDirty(true); };
  async function save(reason?: string) {
    setErr('');
    try {
      onSaved(await api<A>(`/v1/assessments/${a.id}/rubric`, json('PUT', { totalMarks, reason,
        criteria: rows.map(({ name, description, weightPct, courseOutcomeId, levels }) => ({ name, description, weightPct: Number(weightPct), courseOutcomeId, levels })) })));
      setDirty(false); setAsk(false);
    } catch (e) { setErr(errText(e)); }
  }
  // Programme outcomes reached through the rubric: criterion weightage × the CO's share for each PO.
  const poShare = new Map<string, number>();
  for (const r of rows) for (const p of co(r.courseOutcomeId)?.pos ?? []) poShare.set(p.code, (poShare.get(p.code) ?? 0) + (r.weightPct * p.weightPct) / 100);
  return (
    <>
      {live && <div className="banner warn"><span>Students can already see this rubric. Changes need a reason and are recorded{a.revisions ? ` (${a.revisions} change${a.revisions > 1 ? 's' : ''} so far)` : ''}.</span></div>}
      {OUTCOMES_ENABLED && !a.cos.length && <div className="banner warn" role="alert"><span>This course has no course outcomes yet. Rubric criteria are tied to course outcomes: <a className="lnk" href={`/faculty/settings?tab=outcomes&course=${a.course.id}`}>set them up with their PO weightages in Settings</a>.</span></div>}
      <div className="grid g2" style={{ alignItems: 'end' }}>
        <Field label="Total marks" id="tot"><input id="tot" className="in mono" type="number" min={1} max={100} step={1} value={totalMarks}
          onChange={(e) => { setTotalMarks(Number(e.target.value)); setDirty(true); }} /></Field>
        {a.templates.length > 0 ? <label className="bdd"><span>Start from a rubric template</span>
          <select aria-label="Start from a rubric template" defaultValue="" onChange={(e) => useTemplate(e.target.value)}>
            <option value="">Choose a template</option>{a.templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.criteria.length} criteria)</option>)}
          </select>
        </label> : <span />}
      </div>
      <div className="card" data-testid="weight-total" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--s2)' }}>
        <div className="ch"><b>Total weightage</b><b className={`mono ${Math.abs(weightSum - 100) < 0.05 ? 't-g' : 't-r'}`} style={{ fontSize: 20 }}>{weightSum}% <span className="ms">of 100%</span></b></div>
        <div style={{ display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', background: 'var(--line)' }} aria-hidden>
          {rows.map((r, i) => <span key={i} title={`${r.name}: ${r.weightPct}%`} style={{ width: `${Math.min(100, Number(r.weightPct) || 0)}%`, background: `hsl(${(i * 67) % 360} 55% 50%)` }} />)}
        </div>
        <span className="ms">{Math.abs(weightSum - 100) < 0.05 ? `${rows.length} criteria · ${totalMarks} marks` : weightSum > 100 ? `${r2(weightSum - 100)}% over. Lower a slider.` : `${r2(100 - weightSum)}% left to give.`}</span>
      </div>
      <p className="sub" style={{ margin: 0 }}>Give each criterion a weightage. Weightages add up to 100%; marks follow from the total.{OUTCOMES_ENABLED ? ' Tie each criterion to the course outcome it assesses.' : ''}</p>
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {rows.map((r, i) => {
          const c = co(r.courseOutcomeId);
          return (
            <div key={i} data-testid="criterion" style={{ borderTop: i ? '1px solid var(--line)' : 0, paddingTop: i ? 12 : 0 }}>
              <div className="grid" style={{ gridTemplateColumns: OUTCOMES_ENABLED ? 'minmax(0,2.4fr) minmax(0,2fr) minmax(0,1.2fr) 44px' : 'minmax(0,2.4fr) minmax(0,2fr) 44px', gap: 8, alignItems: 'end' }}>
                <Field label="Criterion" id={`rn${i}`}><input id={`rn${i}`} className="in" value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></Field>
                <Field label={`Weightage · ${r.weightPct}%`} id={`rw${i}`}><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input id={`rw${i}`} aria-label={`Weightage for ${r.name || `criterion ${i + 1}`}`} type="range" step={1} min={0} max={100} value={r.weightPct}
                    style={{ flex: 1, accentColor: `hsl(${(i * 67) % 360} 55% 50%)` }} onChange={(e) => set(i, { weightPct: Number(e.target.value) })} />
                  <input aria-label={`Weightage % for ${r.name || `criterion ${i + 1}`}`} className="in mono" type="number" step={0.5} min={0} max={100} value={r.weightPct}
                    style={{ width: 64, padding: '0 6px' }} onChange={(e) => set(i, { weightPct: Number(e.target.value) })} /></div></Field>
                {OUTCOMES_ENABLED && <Field label="Course outcome" id={`rc${i}`}><select id={`rc${i}`} aria-label={`Course outcome for ${r.name || `criterion ${i + 1}`}`} className="in" value={r.courseOutcomeId ?? ''} onChange={(e) => set(i, { courseOutcomeId: e.target.value || null })}>
                  <option value="">Choose</option>{a.cos.map((o) => <option key={o.id} value={o.id}>{o.code}{o.status !== 'approved' ? ' (not approved)' : ''}</option>)}
                </select></Field>}
                <button className="ib" aria-label={`Remove criterion ${i + 1}`} disabled={rows.length === 1} onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }}>×</button>
              </div>
              <div className="ch" style={{ marginTop: 6 }}>
                <span className="ms"><b className="mono">{r2((totalMarks * (Number(r.weightPct) || 0)) / 100)} marks</b>
                  {OUTCOMES_ENABLED && <>{' · '}{c ? <>{autoIds.has(i) && <span className="pill b" style={{ marginRight: 6 }}>Auto-mapped</span>}{c.statement}{c.pos.length ? <> · {c.pos.map((p) => `${p.code} ${p.weightPct}%`).join(', ')}</> : null}</> : 'Pick the course outcome this criterion assesses.'}</>}</span>
                <button type="button" className="lnk" style={{ background: 'none', border: 0, fontSize: 13 }} onClick={() => setOpenLevels(openLevels === i ? null : i)}>{r.levels?.length ? `${r.levels.length} levels` : 'Add levels (optional)'}</button>
              </div>
              {openLevels === i && <Levels levels={r.levels ?? []} max={r2((totalMarks * r.weightPct) / 100)} onChange={(levels) => set(i, { levels: levels.length ? levels : null })} />}
            </div>
          );
        })}
      </div>
      <div className="ch">
        <span className="acts" style={{ margin: 0 }}>
          <button className="btn" onClick={() => { setRows([...rows, { name: '', description: '', marks: 0, weightPct: 0, courseOutcomeId: null, levels: null }]); setDirty(true); }}>+ Add criterion</button>
          {rows.length > 1 && <button className="btn" onClick={spread}>Split weightage equally</button>}
        </span>
        <span data-testid="rubric-total" className="ms">Weightage <b className={`mono ${Math.abs(weightSum - 100) < 0.05 ? 't-g' : 't-r'}`}>{weightSum}%</b> of 100% · <b className="mono">{totalMarks}</b> marks</span>
      </div>
      {OUTCOMES_ENABLED && poShare.size > 0 && <p className="ms" data-testid="po-share" style={{ margin: 0 }}>Programme outcomes covered: {[...poShare.entries()].sort(([x], [y]) => x.localeCompare(y, undefined, { numeric: true })).map(([k, v]) => `${k} ${r2(v)}%`).join(' · ')}</p>}
      <div className="acts"><button className="btn p" disabled={!dirty || !ok} onClick={() => (live ? setAsk(true) : save())}>{live ? 'Save rubric change' : 'Save rubric'}</button></div>
      {ask && <ReasonModal onClose={() => setAsk(false)} onSubmit={save} />}
    </>
  );
}

function Levels({ levels, max, onChange }: { levels: Level[]; max: number; onChange: (l: Level[]) => void }) {
  const preset = () => onChange([{ label: 'Excellent', points: max, descriptor: '' }, { label: 'Good', points: Math.round(max * 0.7 * 2) / 2, descriptor: '' }, { label: 'Needs work', points: Math.round(max * 0.4 * 2) / 2, descriptor: '' }]);
  return (
    <div className="fb" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {!levels.length && <div className="ch"><span className="ms">Levels help students see what each mark means.</span><button className="btn" onClick={preset}>Add 3 levels</button></div>}
      {levels.map((l, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 2fr 32px', gap: 6 }}>
          <input aria-label={`Level ${i + 1} label`} value={l.label} onChange={(e) => onChange(levels.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input aria-label={`Level ${i + 1} points`} type="number" step={0.5} min={0} max={max} value={l.points} onChange={(e) => onChange(levels.map((x, j) => (j === i ? { ...x, points: Number(e.target.value) } : x)))} />
          <input aria-label={`Level ${i + 1} description`} placeholder="What this looks like" value={l.descriptor} onChange={(e) => onChange(levels.map((x, j) => (j === i ? { ...x, descriptor: e.target.value } : x)))} />
          <button className="abtn icon del" aria-label={`Remove level ${i + 1}`} onClick={() => onChange(levels.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      {levels.length > 0 && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...levels, { label: '', points: 0, descriptor: '' }])}>+ Level</button>}
    </div>
  );
}

function ReasonModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (r: string) => void }) {
  const [r, setR] = useState('');
  return (
    <Modal title="Why are you changing the rubric?" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}>Students can already see it. Your reason is kept with the change.</p>
      <textarea aria-label="Reason for the change" className="in" rows={3} value={r} onChange={(e) => setR(e.target.value)} placeholder="e.g. Moved 1 mark from Design to Testing after the class discussion" />
      <div className="acts" style={{ marginTop: 14 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn p" disabled={r.trim().length < 5} onClick={() => onSubmit(r.trim())}>Save change</button></div>
    </Modal>
  );
}

// ---------------- Step 4: Publish ----------------
/** Pilot (2 Dec 2026): no viva yet, so this step is just "who gets it, by when, what they submit" and the publish button. */
function PublishStep({ a, live, onPublished, beforePublish }: { a: A; live: boolean; onPublished: (n: number, failed: number) => void; beforePublish?: () => Promise<unknown> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pubResults, setPubResults] = useState(false);
  const [issues, setIssues] = useState(a.issues);
  useEffect(() => setIssues(a.issues), [a.issues]);
  async function publish() {
    setBusy(true);
    try { await beforePublish?.(); const r = await api<A & { notified: number; emailFailed?: number }>(`/v1/assessments/${a.id}/publish`, json('POST')); onPublished(r.notified, r.emailFailed ?? 0); }
    catch (e) {
      setConfirm(false);
      if (e instanceof ApiFailure && (e.body.details as { issues?: A['issues'] })?.issues) { setIssues((e.body.details as { issues: A['issues'] }).issues); toast('Not published yet. Fix the items under “Before you publish”.'); }
      else toast(errText(e));
    } finally { setBusy(false); }
  }
  // No section picked: publishing sends it to every section of the course.
  const chosen = a.sections.some((s) => s.chosen) ? a.sections.filter((s) => s.chosen) : a.sections;
  const students = chosen.reduce((n, s) => n + s.students, 0);
  // Required before publishing (7 Dec 2026): a future due date and at least one section or batch chosen.
  const blockers = [
    !a.sections.some((s) => s.chosen) && 'Choose who gets this: at least one section or batch.',
    !a.dueAt ? 'Set a due date.' : new Date(a.dueAt) <= new Date() ? 'The due date has passed. Pick a later one.' : a.opensAt && new Date(a.dueAt) <= new Date(a.opensAt) ? 'The due date must be after the open date.' : false,
  ].filter((x): x is string => !!x);
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not set');
  return (
    <>
      <div className="facts" data-testid="publish-summary" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <div><span>Who gets it</span><b>{a.sections.some((s) => s.chosen) ? `${students} students · ${chosen.map((s) => s.name).join(', ')}` : 'Not chosen yet'}</b></div>
        <div><span>Opens</span><b>{a.opensAt ? when(a.opensAt) : 'Now, when you publish'}</b></div>
        <div><span>Due</span><b>{a.dueAt ? when(a.dueAt) : 'Not set yet'}</b></div>
        <div><span>Work</span><b>{a.mode === 'team' ? `Teams of ${a.teamMax}` : 'Individual'}</b></div>
        <div><span>What they submit</span><b>{a.deliverables.map((d) => d.label).join(', ')}</b></div>
        <div><span>Marked on</span><b>{a.criteria.length} criteria, out of {a.totalMarks}</b></div>
        <div><span>Judged against</span><b>{[a.understanding.guidelinesFile && 'Project guidelines', a.understanding.syllabusFile && 'Syllabus', 'Rubric'].filter(Boolean).join(', ')}</b></div>
      </div>
      <p className="ms" style={{ margin: 0, display: 'flex', alignItems: 'center' }}>How AI marking works<Info>As soon as each project is submitted, the AI marks it on its own against your rubric{OUTCOMES_ENABLED ? ', its course outcomes,' : ''} and the project guidelines and syllabus you uploaded. Each student gets a mark and a written reason for every criterion. You review the ranking and publish results.</Info></p>
      {!live && (
        <div className="card" style={{ background: 'var(--s2)' }} data-testid="checklist">
          {blockers.length ? (
            <><b>Needed before you can publish</b><ul className="rules" data-testid="publish-blockers">{blockers.map((x) => <li key={x}>{x} <span className="ms">(Who and when)</span></li>)}</ul></>
          ) : issues.length ? (
            <><b>Worth checking (optional, publishing still works)</b><ul className="rules">{issues.map((x, i) => <li key={i}>{x.message} <span className="ms">({SECTION[x.step] ?? 'above'})</span></li>)}</ul></>
          ) : <span className="t-g"><b>Ready to publish.</b> {students} students in {chosen.map((s) => s.name).join(', ')} will get an email.</span>}
        </div>
      )}
      {!live && <div className="acts"><button className="btn p lg" disabled={busy || blockers.length > 0} title={blockers.length ? blockers.join(' ') : undefined} onClick={() => setConfirm(true)}>Publish assessment</button></div>}
      {live && (
        <div className="card" style={{ background: 'var(--s2)', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }} data-testid="live-actions">
          <span><b>This assessment is live.</b> <span className="ms">After AI marking, review the ranking and publish results to students.</span></span>
          <span className="acts" style={{ margin: 0 }}>
            <Link className="btn" href={`/faculty/assessments/${a.id}/students`}>Students</Link>
            <Link className="btn" href={`/faculty/assessments/${a.id}/results`}>Open results</Link>
            <button className="btn p" disabled={busy} onClick={() => setPubResults(true)}>Publish results</button>
          </span>
        </div>
      )}
      {pubResults && (
        <Modal title="Publish results to students?" onClose={() => setPubResults(false)}>
          <p style={{ margin: 0 }}>Every student whose project is marked will see their mark and the reasons, and can raise a grievance. You can still change marks afterwards.</p>
          <div className="acts" style={{ marginTop: 18 }}><button className="btn" onClick={() => setPubResults(false)}>Cancel</button>
            <button className="btn p" disabled={busy} onClick={async () => {
              setBusy(true);
              try { const r = await api<{ published: number }>(`/v1/assessments/${a.id}/results/publish`, json('POST')); toast(`Results published for ${r.published} project${r.published === 1 ? '' : 's'}`); setPubResults(false); }
              catch (e) { toast(errText(e)); setPubResults(false); } finally { setBusy(false); }
            }}>{busy ? 'Publishing…' : 'Publish results'}</button></div>
        </Modal>
      )}
      {confirm && (
        <Modal title="Publish this assessment?" onClose={() => setConfirm(false)}>
          <p style={{ margin: 0 }}>{students} student{students === 1 ? '' : 's'} in {chosen.map((s) => s.name).join(', ')} will be emailed.</p>
          <p style={{ marginBottom: 0 }}>The rubric, the project guidelines and the syllabus will be <b>locked</b>, so every project is marked against the same standard. Rubric changes will need a reason.</p>
          <div className="acts" style={{ marginTop: 18 }}><button className="btn" onClick={() => setConfirm(false)}>Cancel</button><button className="btn p" disabled={busy} onClick={publish}>{busy ? 'Publishing…' : 'Publish'}</button></div>
        </Modal>
      )}
    </>
  );
}

// ---------------- AI viva settings (pilot, 6 Dec 2026) ----------------
/** On/off, weight, team focus, length, number of questions and the faculty's own questions. Locked after publish. */
function VivaSettings({ a, live, onSaved }: { a: A; live: boolean; onSaved: (d: A) => void }) {
  const toast = useToast();
  const [v, setV] = useState<VivaConfig>({ enabled: false, weightPct: 20, teamFocus: 'own_and_project', windowHours: 24, ...a.viva });
  const [bank, setBank] = useState((a.viva.bank ?? []).join('\n'));
  const [newType, setNewType] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify({ ...v, bank: undefined }) !== JSON.stringify({ enabled: false, weightPct: 20, teamFocus: 'own_and_project', windowHours: 24, ...a.viva, bank: undefined }) || bank !== (a.viva.bank ?? []).join('\n');
  async function save() {
    setBusy(true);
    try {
      const lines = bank.split('\n').map((x) => x.replace(/^\s*(-|\d+[.)])\s*/, '').trim()).filter((x) => x.length >= 3).slice(0, 20);
      if (v.enabled && !v.focus.length) { toast('Pick at least one type of question.'); return; }
      onSaved(await api<A>(`/v1/assessments/${a.id}/viva`, json('PUT', { ...v, instructions: v.instructions?.trim() || undefined, bank: lines })));
    } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  const custom = v.customFocus ?? [];
  const addType = () => {
    const t = newType.trim();
    if (t.length < 2) return;
    if (custom.length >= 5) { toast('Up to 5 of your own types.'); return; }
    if (!custom.some((x) => x.toLowerCase() === t.toLowerCase())) setV({ ...v, customFocus: [...custom, t.slice(0, 80)] });
    setNewType('');
  };
  return (
    <div className="card" style={{ background: 'var(--s2)', display: 'flex', flexDirection: 'column', gap: 16 }} data-testid="viva-settings">
      <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <input type="checkbox" checked={!!v.enabled} disabled={live} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />
        <b>AI viva</b>
        <Info label="About the AI viva">A spoken viva opens for each student as soon as the AI has evaluated their submission. Camera on, one attempt.</Info>
      </label>
      {v.enabled && <>
        <div className="vgrid">
          <label><span className="lbl">Share of each student’s mark</span>
            <select aria-label="Share of each student’s mark" className="in" disabled={live} value={v.weightPct} onChange={(e) => setV({ ...v, weightPct: Number(e.target.value) })}>{[10, 15, 20, 25, 30, 40, 50].map((x) => <option key={x} value={x}>{x}%</option>)}</select></label>
          <label><span className="lbl">Open for (after submitting)</span>
            <select aria-label="Open for (after submitting)" className="in" disabled={live} value={v.windowHours ?? 24} onChange={(e) => setV({ ...v, windowHours: Number(e.target.value) as VivaConfig['windowHours'] })}>{[6, 12, 24, 48, 72].map((x) => <option key={x} value={x}>{x} hours</option>)}</select></label>
          <label><span className="lbl">Length</span>
            <select aria-label="Length" className="in" disabled={live} value={v.lengthMin} onChange={(e) => setV({ ...v, lengthMin: Number(e.target.value) as VivaConfig['lengthMin'] })}>{[5, 6, 8].map((x) => <option key={x} value={x}>{x} minutes</option>)}</select></label>
          <label><span className="lbl">Questions</span>
            <select aria-label="Questions" className="in" disabled={live} value={v.questions} onChange={(e) => setV({ ...v, questions: Number(e.target.value) as VivaConfig['questions'] })}>{[4, 6, 8].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
          <label><span className="lbl">Difficulty</span>
            <select aria-label="Difficulty" className="in" disabled={live} value={v.difficulty ?? 'standard'} onChange={(e) => setV({ ...v, difficulty: e.target.value as VivaConfig['difficulty'] })}>
              {VIVA_DIFFICULTY.map((d) => <option key={d} value={d}>{VIVA_DIFFICULTY_LABEL[d]}</option>)}</select></label>
          <label><span className="lbl">Follow-ups after a vague answer</span>
            <select aria-label="Follow-ups after a vague answer" className="in" disabled={live} value={v.followUps ?? 1} onChange={(e) => setV({ ...v, followUps: Number(e.target.value) as VivaConfig['followUps'] })}>
              <option value={0}>None</option><option value={1}>Up to 1 per question</option><option value={2}>Up to 2 per question</option></select></label>
          {a.mode === 'team' && <label style={{ gridColumn: 'span 2' }}><span className="lbl">Team members are asked about</span>
            <select aria-label="Team members are asked about" className="in" disabled={live} value={v.teamFocus} onChange={(e) => setV({ ...v, teamFocus: e.target.value as VivaConfig['teamFocus'] })}>
              <option value="own_and_project">The parts they built + the whole project</option><option value="project">The whole project only</option></select></label>}
        </div>
        <fieldset className="vsec" style={{ border: 0, margin: 0, paddingLeft: 0, paddingRight: 0, paddingBottom: 0 }} data-testid="viva-focus">
          <legend className="lbl" style={{ float: 'left', width: '100%' }}>Types of question the AI asks<Info>Pick at least one. Add your own types below; the AI writes questions of those types too.</Info></legend>
          <div className="vchk">
            {VIVA_FOCUS.filter((f) => f !== 'own_part' || a.mode === 'team').map((f) => (
              <label key={f}><input type="checkbox" disabled={live} checked={v.focus.includes(f)}
                onChange={(e) => setV({ ...v, focus: e.target.checked ? [...v.focus, f] : v.focus.filter((x) => x !== f) })} />{VIVA_FOCUS_LABEL[f]}</label>))}
            <label><input type="checkbox" disabled={live} checked={v.clarify !== false} onChange={(e) => setV({ ...v, clarify: e.target.checked })} data-testid="viva-clarify" />
              What the AI evaluation found unclear<Info>Some questions give the student a chance to explain parts the written work didn’t make clear. Students never see marks or the evaluation.</Info></label>
          </div>
          {custom.length > 0 && <div className="chips" data-testid="viva-custom-list">{custom.map((t) => (
            <span key={t} className="chip on">{t}{!live && <button type="button" aria-label={`Remove ${t}`} onClick={() => setV({ ...v, customFocus: custom.filter((x) => x !== t) })} style={{ marginLeft: 6, background: 'none', border: 0, cursor: 'pointer', color: 'inherit' }}>×</button>}</span>))}</div>}
          {!live && <div style={{ display: 'flex', gap: 8, maxWidth: 520 }}>
            <input className="in" style={{ flex: 1 }} data-testid="viva-custom-focus" aria-label="Add your own type of question" placeholder="Add your own type, e.g. Ethics and data privacy" maxLength={80}
              value={newType} onChange={(e) => setNewType(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addType(); } }} />
            <button type="button" className="btn" data-testid="viva-custom-add" disabled={newType.trim().length < 2 || custom.length >= 5} onClick={addType}>Add type</button>
          </div>}
        </fieldset>
        <div className="vsec">
          <span className="lbl">Guidance for the AI examiner (optional)<Info>e.g. focus on the retrieval step and how they evaluated it, or keep the English simple.</Info></span>
          <textarea className="in" rows={2} maxLength={1000} disabled={live} value={v.instructions ?? ''} onChange={(e) => setV({ ...v, instructions: e.target.value })} aria-label="Guidance for the AI examiner"
            placeholder="e.g. Focus on the retrieval step and how they evaluated it." />
        </div>
        <div className="vsec">
          <span className="lbl">Your own viva questions (optional)<Info>One per line. The AI asks these first, then writes the rest from each submission.</Info></span>
          <textarea className="in" rows={4} disabled={live} value={bank} onChange={(e) => setBank(e.target.value)} aria-label="Your own viva questions" placeholder={'Why did you choose this model?\nHow do you flag low-confidence fields?'} />
        </div>
      </>}
      {!live && dirty && <div className="acts" style={{ margin: 0 }}><button className="btn p" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save viva settings'}</button></div>}
      {live && <span className="ms">Viva settings are locked once students can see the assessment.</span>}
    </div>
  );
}
