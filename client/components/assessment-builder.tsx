'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { VivaConfig } from '@projx/shared';
import { api, ApiFailure } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { DeliverablesEditor, type Item as Deliverable } from './deliverables-editor';
import { JudgeStep, Suggest, useSuggestions } from './judge-step';
import { ErrorCard, Field, Loading, Modal, errText, useToast } from './ui';

interface Level { label: string; points: number; descriptor: string }
interface Crit { name: string; description: string; marks: number; courseOutcomeId: string | null; levels: Level[] | null; guide?: Record<string, string> }
interface A {
  id: string; title: string; kind: 'capstone' | 'code' | 'report'; mode: 'individual' | 'team'; teamMin: number | null; teamMax: number | null; teamLockAt: string | null;
  opensAt: string | null; dueAt: string | null; latePolicy: { allowed: boolean; graceDays: number; penaltyPctPerDay: number } | null; brief: string; weightPct: number | null;
  status: 'draft' | 'published' | 'closed'; viva: VivaConfig; revisions: number;
  course: { id: string; code: string; name: string }; term: { startsOn: string; endsOn: string };
  sections: { id: string; name: string; students: number; chosen: boolean }[]; criteria: (Crit & { id: string })[];
  cos: { id: string; code: string; statement: string; status: string; pos: { code: string; strength: number }[] }[];
  templates: { id: string; name: string; criteria: { name: string; marks: number; description: string }[] }[];
  exclusions: { id: string; name: string; size: number; sha256: string }[];
  policy: { lateDefault: { allowed: boolean; graceDays: number; penaltyPctPerDay: number }; languages: string[] };
  issues: { step: 1 | 2 | 3 | 4; message: string }[];
  deliverables: Deliverable[]; crossSectionTeams: boolean; autoNudges: boolean;
  understanding: Record<string, string>; similarityThreshold: number; similarityPenaltyPct: number;
}
const TEAM_SIZES = [1, 2, 3, 4, 5, 6, 7, 8];
const STEPS = ['Basics', 'Rubric', 'How you’ll judge it', 'Publish'];
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

/** 3-step assessment builder (prototype facultyCreate). Step 1 autosaves; publishing runs the server checks. */
export function AssessmentBuilder({ id }: { id: string }) {
  const toast = useToast();
  const router = useRouter();
  const { data, error, loading, reload, setData } = useApi<A>(`/v1/assessments/${id}`);
  const [step, setStep] = useState(1);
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
  useEffect(() => { window.scrollTo({ top: 0 }); if (step === 4) reload(); }, [step, reload]); // each step opens at the top; fresh publish checklist
  const [filling, setFilling] = useState(false);
  async function fillFrom(f: File) {
    setFilling(true);
    try {
      const fd = new FormData(); fd.append('file', f);
      const r = await api<{ filled: string[]; check: string[]; via: string }>(`/v1/assessments/${id}/prefill`, { method: 'POST', body: fd });
      await reload();
      toast(r.via === 'text' ? 'We couldn’t find our template’s labels, so the text went into the brief. Please fill the rest.' : `Filled ${r.filled.length} sections from ${f.name}.${r.check.length ? ` Please check: ${r.check.join(', ')}.` : ''}`);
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
        {!live && <label className="btn" htmlFor="fill-doc" title="Our Word template fills every field; any other brief is read by the AI">{filling ? 'Reading…' : 'Fill from a document'}
          <input id="fill-doc" type="file" className="sr" accept=".docx,.pdf" disabled={filling} onChange={(e) => { const f = e.target.files?.[0]; if (f) fillFrom(f); e.target.value = ''; }} /></label>}
        <span className="sub" role="status" data-testid="save-state">{saving === 'saving' ? 'Saving…' : saving === 'saved' ? 'Draft saved' : saving === 'error' ? 'Not saved' : `Step ${step} of 4`}</span>
      </div>
      <div className="wsteps" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))', maxWidth: 760, margin: '0 auto', width: '100%' }}>
        {STEPS.map((l, i) => (
          <button key={l} className={i + 1 < step ? 'd' : i + 1 === step ? 'c' : ''} style={{ background: 'none', border: 0, textAlign: 'left', padding: 0, cursor: 'pointer' }} onClick={async () => { flush(); await beforeLeave.current(); setStep(i + 1); }}>
            <i /><span>{i + 1}. {l}{a.issues.some((x) => x.step === i + 1) && !live ? ' •' : ''}</span>
          </button>
        ))}
      </div>
      <section className="card" style={{ maxWidth: 760, margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
        {step === 1 && <Basics a={a} live={live} patch={patch} reload={reload} onSaved={(d: A & { flagged?: number }) => { setData(d); if (d.flagged) toast(`${d.flagged} submission${d.flagged > 1 ? 's' : ''} need an update. Those students were emailed.`); }} />}
        {step === 2 && <Rubric a={a} live={live} register={(fn) => { beforeLeave.current = fn; }} onSaved={(d) => { setData(d); toast(live ? 'Rubric updated and change recorded' : 'Rubric saved'); }} />}
        {step === 3 && <JudgeStep id={a.id} live={live} criteria={a.criteria.map((c) => ({ id: c.id, name: c.name, marks: c.marks, description: c.description, guide: c.guide ?? {} }))}
          understanding={a.understanding} threshold={a.similarityThreshold} penalty={a.similarityPenaltyPct} onIssues={(issues) => setData((cur) => (cur ? { ...cur, issues } : cur))} />}
        {step === 4 && <PublishStep a={a} live={live} onPublished={(n) => { toast(`Published. ${n} students notified.`); router.push('/faculty/assessments'); }} />}
        <div className="cardfoot" style={{ marginTop: 0 }}>
          {step > 1 ? <button className="btn" onClick={async () => { await beforeLeave.current(); setStep(step - 1); }}>Back</button>
            : <button className="btn" onClick={async () => { await flush(); await inflight.current; router.push('/faculty/assessments'); }}>{live ? 'Done' : 'Save and close'}</button>}
          {step < 4 && <button className="btn p" onClick={async () => { flush(); await beforeLeave.current(); setStep(step + 1); }}>Next: {STEPS[step]}</button>}
        </div>
      </section>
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
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="lbl">Who gets it (sections or batches)</legend>
        {!live && <div className="ms" style={{ display: 'flex', gap: 12, marginBottom: 6 }}>
          <span style={{ flex: 1 }}>{a.sections.some((x) => x.chosen) ? `${a.sections.filter((x) => x.chosen).reduce((n, x) => n + x.students, 0)} students will get this.` : 'Pick who gets this assessment.'}</span>
          <button type="button" className="lnk" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => patch({ sectionIds: a.sections.map((x) => x.id) }, true)}>All</button>
          <button type="button" className="lnk" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => patch({ sectionIds: [] }, true)}>None</button>
        </div>}
        <div className="chips">{a.sections.map((s) => {
          const ids = a.sections.filter((x) => x.chosen).map((x) => x.id);
          return <button type="button" key={s.id} className={`chip ${s.chosen ? 'on' : ''}`} aria-pressed={s.chosen} disabled={live}
            onClick={() => patch({ sectionIds: s.chosen ? ids.filter((x) => x !== s.id) : [...ids, s.id] }, true)}>{s.name} ({s.students})</button>;
        })}</div>
      </fieldset>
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
      {a.mode === 'team' && (
        <div className="grid g2">
          <Field label="Team lock date" id="tl"><input id="tl" className="in" type="datetime-local" value={toLocal(a.teamLockAt)} onChange={(e) => patch({ teamLockAt: fromLocal(e.target.value) })} /></Field>
          <div>
            <span className="lbl">Team size (members)</span>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <label className="ms" htmlFor="tmin">Smallest</label>
              <select id="tmin" aria-label="Smallest team" className="in" style={{ width: 'auto' }} disabled={live} value={a.teamMin ?? 2}
                onChange={(e) => { const mn = Number(e.target.value); patch({ teamMin: mn, teamMax: Math.max(mn, a.teamMax ?? mn) }, true); }}>
                {TEAM_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <label className="ms" htmlFor="tmax">Largest</label>
              <select id="tmax" aria-label="Largest team" className="in" style={{ width: 'auto' }} disabled={live} value={a.teamMax ?? 4}
                onChange={(e) => patch({ teamMax: Number(e.target.value) }, true)}>
                {TEAM_SIZES.filter((n) => n >= (a.teamMin ?? 1)).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            {!live && <Suggest s={sug.teamSize} current={`${a.teamMin}-${a.teamMax}`} show={(v) => String(v).replace('-', ' to ')} onUse={(v) => { const [mn, mx] = String(v).split('-').map(Number); patch({ teamMin: mn, teamMax: mx }, true); }} />}
          </div>
          <label className="tog" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={a.crossSectionTeams} disabled={live && a.status !== 'published'} onChange={(e) => patch({ crossSectionTeams: e.target.checked }, true)} /><span />Students can team up with classmates from other sections</label>
        </div>
      )}
      <div className="grid g3">
        <Field label="Opens" id="op"><input id="op" className="in" type="datetime-local" value={toLocal(a.opensAt)} onChange={(e) => patch({ opensAt: fromLocal(e.target.value) })} /></Field>
        <Field label="Due" id="du"><input id="du" className="in" type="datetime-local" value={toLocal(a.dueAt)} onChange={(e) => patch({ dueAt: fromLocal(e.target.value) })} /></Field>
        <Field label="Weight in final grade" id="wt"><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input id="wt" className="in mono" type="number" min={1} max={100} value={a.weightPct ?? ''} onChange={(e) => patch({ weightPct: e.target.value ? Number(e.target.value) : null })} /><span className="ms">%</span></div>
          <Suggest s={sug.weightPct} current={a.weightPct} show={(v) => `${v}%`} onUse={(v) => patch({ weightPct: v }, true)} /></Field>
      </div>
      <p className="ms" style={{ margin: '-8px 0 0' }}>Term runs {a.term.startsOn} to {a.term.endsOn}.</p>
      <Field label="Brief for students" id="br"><textarea id="br" className="in" rows={4} value={a.brief} onChange={(e) => patch({ brief: e.target.value })} placeholder="What students should build, and what to submit." /></Field>
      <DeliverablesEditor<A> assessmentId={a.id} items={a.deliverables} live={live} onSaved={onSaved} />
      <Guidelines a={a} live={live} reload={reload} />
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
    </>
  );
}

/** Faculty's guidelines document (PDF/Word): its text joins the source of truth so the AI reads it for every project. */
function Guidelines({ a, live, reload }: { a: A; live: boolean; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const g = a.understanding.guidelines, name = a.understanding.guidelinesFile;
  async function up(f: File) {
    setBusy(true);
    try { const fd = new FormData(); fd.append('file', f); const r = await api<{ chars: number }>(`/v1/assessments/${a.id}/guidelines`, { method: 'POST', body: fd }); toast(`Read ${f.name}: ${Math.round(r.chars / 100) / 10}k characters. The AI will use it as context.`); reload(); }
    catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  async function drop() { try { await api(`/v1/assessments/${a.id}/guidelines`, json('DELETE')); toast('Guidelines removed'); reload(); } catch (e) { toast(errText(e)); } }
  return (
    <div data-testid="guidelines">
      <span className="lbl">Guidelines document for the AI (optional)</span>
      {g ? (
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="ch"><span><b>{name ?? 'Guidelines'}</b> <span className="ms">· {Math.round(g.length / 100) / 10}k characters read</span></span>
            <span className="acts" style={{ margin: 0 }}><button className="abtn" onClick={() => setOpen(!open)}>{open ? 'Hide text' : 'Show what was read'}</button>{!live && <button className="abtn del" onClick={drop}>Remove</button>}</span></div>
          <p className="ms" style={{ margin: 0 }}>The AI reads this with every project, alongside your rubric and “How you’ll judge it”.</p>
          <div className={`reveal ${open ? 'open' : ''}`}><div><pre className="ms" style={{ whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto', margin: 0, background: 'var(--s2)', padding: 12, borderRadius: 8 }}>{g}</pre></div></div>
        </div>
      ) : live ? <p className="ms" style={{ margin: 0 }}>No guidelines document was attached.</p> : (
        <label className="drop" htmlFor="guide" style={{ padding: 18 }}>
          <b>{busy ? 'Reading the document…' : 'Upload your guidelines (PDF or Word)'}</b>
          <div className="sub">Project ideas, minimum requirements, what the demo should show. The AI uses it as context when marking every project.</div>
          <input id="guide" type="file" className="sr" accept=".pdf,.docx" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) up(f); e.target.value = ''; }} />
        </label>
      )}
    </div>
  );
}

// ---------------- Step 2 ----------------
function Rubric({ a, live, onSaved, register }: { a: A; live: boolean; onSaved: (d: A) => void; register: (fn: () => Promise<unknown>) => void }) {
  const [rows, setRows] = useState<Crit[]>(a.criteria.map(({ name, description, marks, courseOutcomeId, levels }) => ({ name, description, marks, courseOutcomeId, levels })));
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [openLevels, setOpenLevels] = useState<number | null>(null);
  useEffect(() => { if (!dirty) setRows(a.criteria.map(({ name, description, marks, courseOutcomeId, levels }) => ({ name, description, marks, courseOutcomeId, levels }))); }, [a, dirty]);
  const total = useMemo(() => rows.reduce((s, r) => s + (Number(r.marks) || 0), 0), [rows]);
  // Drafts: unsaved rubric changes are saved when leaving the step (no lost work). Published rubrics still need a reason.
  useEffect(() => {
    register(async () => { if (dirty && !live && rows.every((r) => r.name.trim())) await save(); });
    return () => register(async () => {});
  });
  const co = (id: string | null) => a.cos.find((c) => c.id === id);
  const set = (i: number, p: Partial<Crit>) => { setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r))); setDirty(true); };
  const useTemplate = (tid: string) => {
    const t = a.templates.find((x) => x.id === tid); if (!t) return;
    setRows(t.criteria.map((c, i) => ({ name: c.name, description: c.description, marks: c.marks, courseOutcomeId: a.cos[Math.min(i, a.cos.length - 1)]?.id ?? null, levels: null })));
    setDirty(true);
  };
  async function save(reason?: string) {
    setErr('');
    try { onSaved(await api<A>(`/v1/assessments/${a.id}/rubric`, json('PUT', { criteria: rows, reason }))); setDirty(false); setAsk(false); }
    catch (e) { setErr(errText(e)); }
  }
  return (
    <>
      {live && <div className="banner warn"><span>Students can already see this rubric. Changes need a reason and are recorded{a.revisions ? ` (${a.revisions} change${a.revisions > 1 ? 's' : ''} so far)` : ''}.</span></div>}
      {!a.cos.length && <div className="banner warn" role="alert"><span>This course has no course outcomes yet. <a className="lnk" href={`/faculty/settings?tab=outcomes&course=${a.course.id}`}>Set them up in Settings</a>.</span></div>}
      <div className="grid g2" style={{ alignItems: 'end' }}>
        <label className="bdd"><span>Start from a rubric template</span>
          <select aria-label="Start from a rubric template" defaultValue="" onChange={(e) => useTemplate(e.target.value)}>
            <option value="">Choose a template</option>{a.templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.criteria.length} criteria)</option>)}
          </select>
        </label>
        <p className="sub" style={{ margin: 0 }}>Templates come from the programme admin. You can change marks here.</p>
      </div>
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {rows.map((r, i) => {
          const c = co(r.courseOutcomeId);
          return (
            <div key={i} data-testid="criterion" style={{ borderTop: i ? '1px solid var(--line)' : 0, paddingTop: i ? 12 : 0 }}>
              <div className="grid" style={{ gridTemplateColumns: 'minmax(0,3fr) minmax(0,1fr) minmax(0,1.3fr) 44px', gap: 8, alignItems: 'end' }}>
                <Field label="Criterion" id={`rn${i}`}><input id={`rn${i}`} className="in" value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></Field>
                <Field label="Marks" id={`rm${i}`}><input id={`rm${i}`} aria-label={`Marks for ${r.name || `criterion ${i + 1}`}`} className="in mono" type="number" step={0.5} min={0.5} max={10} value={r.marks} onChange={(e) => set(i, { marks: Number(e.target.value) })} /></Field>
                <Field label="Course outcome" id={`rc${i}`}><select id={`rc${i}`} aria-label={`Course outcome for ${r.name || `criterion ${i + 1}`}`} className="in" value={r.courseOutcomeId ?? ''} onChange={(e) => set(i, { courseOutcomeId: e.target.value || null })}>
                  <option value="">Choose</option>{a.cos.map((o) => <option key={o.id} value={o.id}>{o.code}{o.status !== 'approved' ? ' (not approved)' : ''}</option>)}
                </select></Field>
                <button className="ib" aria-label={`Remove criterion ${i + 1}`} disabled={rows.length === 1} onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }}>×</button>
              </div>
              <div className="ch" style={{ marginTop: 6 }}>
                <span className="ms">{c ? c.statement : 'Pick the course outcome this criterion assesses.'}</span>
                <button type="button" className="lnk" style={{ background: 'none', border: 0, fontSize: 13 }} onClick={() => setOpenLevels(openLevels === i ? null : i)}>{r.levels?.length ? `${r.levels.length} levels` : 'Add levels (optional)'}</button>
              </div>
              {openLevels === i && <Levels levels={r.levels ?? []} max={r.marks} onChange={(levels) => set(i, { levels: levels.length ? levels : null })} />}
            </div>
          );
        })}
      </div>
      <div className="ch">
        <button className="btn" onClick={() => { setRows([...rows, { name: '', description: '', marks: 1, courseOutcomeId: null, levels: null }]); setDirty(true); }}>+ Add criterion</button>
        <span data-testid="rubric-total">Total <b className={`mono ${Math.abs(total - 10) < 1e-9 ? 't-g' : 't-r'}`}>{total}</b> of 10 marks</span>
      </div>
      <div className="acts"><button className="btn p" disabled={!dirty || rows.some((r) => !r.name.trim())} onClick={() => (live ? setAsk(true) : save())}>{live ? 'Save rubric change' : 'Save rubric'}</button></div>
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
function PublishStep({ a, live, onPublished }: { a: A; live: boolean; onPublished: (n: number) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pubResults, setPubResults] = useState(false);
  const [issues, setIssues] = useState(a.issues);
  useEffect(() => setIssues(a.issues), [a.issues]);
  async function publish() {
    setBusy(true);
    try { const r = await api<A & { notified: number }>(`/v1/assessments/${a.id}/publish`, json('POST')); onPublished(r.notified); }
    catch (e) {
      setConfirm(false);
      if (e instanceof ApiFailure && (e.body.details as { issues?: A['issues'] })?.issues) setIssues((e.body.details as { issues: A['issues'] }).issues);
      else toast(errText(e));
    } finally { setBusy(false); }
  }
  const chosen = a.sections.filter((s) => s.chosen);
  const students = chosen.reduce((n, s) => n + s.students, 0);
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not set');
  return (
    <>
      <div className="facts" data-testid="publish-summary" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <div><span>Who gets it</span><b>{chosen.length ? `${students} students · ${chosen.map((s) => s.name).join(', ')}` : 'No section chosen'}</b></div>
        <div><span>Opens</span><b>{when(a.opensAt)}</b></div>
        <div><span>Due</span><b>{when(a.dueAt)}</b></div>
        <div><span>Work</span><b>{a.mode === 'team' ? `Teams of ${a.teamMin} to ${a.teamMax}` : 'Individual'}</b></div>
        <div><span>What they submit</span><b>{a.deliverables.map((d) => d.label).join(', ')}</b></div>
        <div><span>Marked on</span><b>{a.criteria.length} criteria, out of {a.criteria.reduce((n, c) => n + c.marks, 0)}</b></div>
      </div>
      <p className="ms" style={{ margin: 0 }}>After the deadline, the AI marks each project on its own against what you wrote under “How you’ll judge it”. You review the ranking and publish results.</p>
      {!live && (
        <div className="card" style={{ background: 'var(--s2)' }} data-testid="checklist">
          {issues.length ? (
            <><b>Before you publish</b><ul className="rules">{issues.map((x, i) => <li key={i}>{x.message} <span className="ms">(step {x.step})</span></li>)}</ul></>
          ) : <span className="t-g"><b>Ready to publish.</b> {students} students in {chosen.map((s) => s.name).join(', ')} will get an email.</span>}
        </div>
      )}
      {!live && <div className="acts"><button className="btn p lg" disabled={busy} onClick={() => setConfirm(true)}>Publish assessment</button></div>}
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
          <p style={{ marginBottom: 0 }}>“How you’ll judge it” will be <b>locked</b>, so every project is marked against the same standard. Rubric changes will need a reason.</p>
          <div className="acts" style={{ marginTop: 18 }}><button className="btn" onClick={() => setConfirm(false)}>Cancel</button><button className="btn p" disabled={busy} onClick={publish}>{busy ? 'Publishing…' : 'Publish'}</button></div>
        </Modal>
      )}
    </>
  );
}
