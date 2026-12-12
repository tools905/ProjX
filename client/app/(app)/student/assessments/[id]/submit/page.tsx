'use client';
import Link from 'next/link';
import { use, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, Modal, errText, useConfirm, useToast } from '@/components/ui';
import { api, ApiFailure } from '@/lib/api';
import { json, useApi } from '@/lib/hooks';
import { vivaWhen, type VivaInfo } from '@/components/viva-card';

interface Repo { url: string; fullName: string; branch: string; commit: string }
interface Item { id: string; kind: 'file' | 'repo' | 'url' | 'text'; label: string; help: string; required: boolean; config: { maxMb?: number; maxFiles?: number; long?: boolean; maxWords?: number | null }; accept: string | null }
interface Review { id: string; by: string; byYou: boolean; verdict: 'confirm' | 'dispute'; reason: string | null; resolution: string | null }
interface Part { id: string; name: string; ownerId: string | null; ownerName: string | null; yours: boolean; reviews: Review[]; disputed: boolean; canReview: boolean }
interface View {
  assessment: { id: string; title: string; mode: 'team' | 'individual'; dueAt: string; course: string; window: { state: 'open' | 'late' | 'not_open' | 'closed'; text: string } };
  items: Item[]; status: 'draft' | 'submitted'; needsUpdate: boolean; canEdit: boolean;
  files: { id: string; itemId: string; name: string; size: number; sha256: string | null; ready: boolean }[];
  answers: Record<string, string | Repo>;
  members: { id: string; name: string; you: boolean; declared: boolean }[];
  parts: Part[]; checklist: { ok: boolean; text: string }[]; claimWindowEndsAt: string | null;
  processing: 'received' | 'scanned' | 'waiting_checks' | 'failed' | null; processingNote: string | null;
  receipt: null | { code: string; number: number; submittedAtText: string; submittedBy: string; late: boolean; lateDays: number; penaltyPct: number; fingerprint: string;
    files: { label: string; name: string; size: number; sha256: string }[]; answers: { label: string; kind: string; value: string | Repo }[] };
  versions: number;
  evaluation: null | { state: 'scheduled' | 'waiting' | 'queued' | 'running' | 'done' | 'failed'; done: number; total: number; pct: number; published: boolean; checks?: 'done' | 'pending';
    startsAt: string | null; position: number | null; running: number; cap: number };
  replace: null | { allowed: boolean; why: string | null; left: number };
}
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** Submit work and the receipt (W-STU-04/05/06) on one page: the form while working, the receipt once submitted. */
export default function SubmitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="student"><Submit id={id} /></RoleGate>;
}

function Submit({ id }: { id: string }) {
  const base = `/v1/student/assessments/${id}/submission`;
  const { data: v, error, loading, reload, setData } = useApi<View>(base);
  const [headTo, setHeadTo] = useState(false);
  // Teammates work on the same submission: pick up their changes when coming back to the tab; follow processing until it settles.
  useEffect(() => { const f = () => reload(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [reload]);
  // Team drafts: pick up teammates' edits every few seconds (inputs being edited keep their local text).
  useEffect(() => {
    if (v?.assessment.mode !== 'team' || v.status !== 'draft') return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 8000);
    return () => clearInterval(t);
  }, [v?.assessment.mode, v?.status, reload]);
  useEffect(() => { // follow the AI evaluation until it finishes
    if (!v?.evaluation || ['done', 'scheduled'].includes(v.evaluation.state) || v.status !== 'submitted') return;
    const t = setTimeout(reload, 4000); return () => clearTimeout(t);
  }, [v, reload]);
  useEffect(() => {
    if (v?.processing !== 'received' && v?.processing !== 'scanned') return;
    const t = setTimeout(reload, 1500); return () => clearTimeout(t);
  }, [v, reload]);
  if (loading && !v) return <main className="wrap"><Loading /></main>;
  if (error?.status === 409) return <main className="wrap"><Link className="back" href={`/student/assessments/${id}`}>← Back to the brief</Link><div className="card" role="alert"><b>Team first</b><p className="sub">{error.message}</p><Link className="btn p" href={`/student/assessments/${id}`}>Go to Your team</Link></div></main>;
  if (error || !v) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const team = v.assessment.mode === 'team';
  return (
    <main className="wrap">
      {headTo && <HeadToViva id={id} onClose={() => setHeadTo(false)} />}
      <Link className="back" href={`/student/assessments/${id}`}>← {v.assessment.title}</Link>
      <div className="head"><div><h1>{v.status === 'submitted' ? 'Submitted' : v.receipt ? 'Replace your submission' : 'Submit your work'}</h1>
        <p className="sub">{v.assessment.course} · due {when(v.assessment.dueAt)}{team ? ` · your team submits once, together` : ''}</p></div></div>
      {v.needsUpdate && <div className="banner warn" role="alert" data-testid="needs-update"><span><b>Update needed.</b> Your faculty now asks for something new. Your earlier receipt still counts, but please add it and submit again.</span></div>}
      {v.assessment.window.text && v.status === 'draft' && <div className={`banner ${v.assessment.window.state === 'late' ? 'warn' : ''}`} role="status"><span>{v.assessment.window.text}</span></div>}
      {v.status === 'submitted' ? <Receipt v={v} base={base} setData={setData} /> : <Form v={v} base={base} setData={setData} reload={reload} onViva={() => setHeadTo(true)} />}
    </main>
  );
}

/** After submitting (12 Dec 2026): the student heads to the viva. That click is what opens viva setup for this project. */
function HeadToViva({ id, onClose }: { id: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { await api('/v1/student/viva-setup/head', json('POST', { assessmentId: id })); router.push(`/student/assessments/${id}/viva?from=submit`); }
    catch (e) { toast(errText(e)); setBusy(false); }
  }
  return (
    <Modal title="Submitted. Head to your viva" onClose={onClose}>
      <div data-testid="head-to-viva" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p className="sub" style={{ margin: 0 }}>Your work is in. The AI viva opens as soon as the AI has read your submission. Viva setup unlocks now and stays open until this viva ends.</p>
        <div className="acts" style={{ margin: 0 }}>
          <button className="btn" onClick={onClose}>Later</button>
          <button className="btn p" disabled={busy} onClick={go} data-testid="head-to-viva-go">{busy ? 'Opening…' : 'Head to viva'}</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------- the form ----------------
function Form({ v, base, setData, reload, onViva }: { v: View; base: string; setData: (d: View) => void; reload: () => void; onViva: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const team = v.assessment.mode === 'team';
  const me = v.members.find((m) => m.you)!;
  const [declared, setDeclared] = useState(me.declared); // ticks at once; the server confirms
  useEffect(() => setDeclared(me.declared), [me.declared]);
  // The own-work confirmation is part of the Submit click (5 Dec 2026), so it doesn't hold the button back.
  const isDeclare = (t: string) => /own work/i.test(t);
  const ready = v.checklist.filter((c) => !isDeclare(c.text)).every((c) => c.ok) && v.canEdit && v.assessment.window.state !== 'not_open';
  const fileItems = v.items.filter((it) => it.kind === 'file');
  const extras = fileItems.length ? v.items.filter((it) => it.kind !== 'file') : [];
  const main = fileItems.length ? fileItems : v.items;
  // Saves run one after another, so a tick sent right after an edit is never cleared by that edit landing later.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const call = (path: string, method: string, body?: unknown) => {
    const run = chain.current.then(async () => {
      try { const d = await api<View>(`${base}${path}`, json(method, body)); setData(d); return d; } catch (e) { toast(errText(e)); if (e instanceof ApiFailure && e.status === 409) reload(); return null; }
    });
    chain.current = run;
    return run;
  };
  async function submit() {
    setBusy(true);
    if (!declared) { const ok = await call('/declare', 'POST', { agree: true }); if (!ok) { setBusy(false); return; } setDeclared(true); }
    const d = await call('/submit', 'POST');
    setBusy(false);
    if (!d) return;
    toast('Submitted. Your receipt is on its way by email.');
    // 12 Dec 2026: with the AI viva on, a "Head to viva" pop-up; clicking it opens viva setup and the viva.
    const viva = await api<{ enabled: boolean }>(`/v1/student/assessments/${d.assessment.id}/viva`).catch(() => null);
    if (viva?.enabled) { onViva(); return; }
    window.scrollTo({ top: 0 });
  }
  return (
    <div className="split">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Simplified 5 Dec 2026: the upload first; links, repository and written answers are optional extras once a file is in. */}
        {main.map((it) => <ItemCard key={it.id} it={it} v={v} base={base} setData={setData} call={call} />)}
        {extras.length > 0 && (
          <details className="card hcard" data-testid="extras">
            <summary style={{ cursor: 'pointer' }}><b>Add a link, repository or written answers</b> <span className="ms">(optional once your file is uploaded)</span></summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 12 }}>{extras.map((it) => <ItemCard key={it.id} it={it} v={v} base={base} setData={setData} call={call} />)}</div>
          </details>
        )}
        {team && <details className="card hcard"><summary style={{ cursor: 'pointer' }}><b>Who built what</b> <span className="ms">(optional)</span></summary><Parts v={v} onSave={(parts) => call('/parts', 'PUT', { parts })} /></details>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card hcard" data-testid="ready">
          <h2>Ready to submit?</h2>
          <ul className="rules" style={{ listStyle: 'none', paddingLeft: 0 }} data-testid="checklist">
            {v.checklist.filter((c) => !isDeclare(c.text)).map((c, i) => <li key={i} className={c.ok ? 't-g' : ''}>{c.ok ? '✓' : '○'} {c.text}</li>)}
          </ul>
          <p className="ms" style={{ margin: 0 }}>By submitting, you confirm this is {team ? 'your team’s' : 'your'} own work and you can explain how it works.</p>
          <button className="btn p lg" disabled={!ready || busy} onClick={submit} data-testid="submit">{busy ? 'Submitting…' : v.receipt ? 'Submit again' : team ? 'Submit for my team' : 'Submit'}</button>
          {v.receipt && <p className="ms" style={{ margin: 0 }}>Until you submit again, receipt {v.receipt.code} stays your active submission.</p>}
        </section>
      </div>
    </div>
  );
}

/** Upload straight to storage with a progress bar, then the server checks the file type and fingerprints it. */
function Files({ it, v, base, setData, disabled }: { it: Item; v: View; base: string; setData: (d: View) => void; disabled: boolean }) {
  const toast = useToast();
  const [up, setUp] = useState<{ name: string; pct: number }[]>([]);
  const files = v.files.filter((f) => f.itemId === it.id);
  const full = files.length + up.length >= (it.config.maxFiles ?? 1);
  async function one(f: File) {
    setUp((u) => [...u, { name: f.name, pct: 0 }]);
    const tick = (pct: number) => setUp((u) => u.map((x) => (x.name === f.name ? { ...x, pct } : x)));
    try {
      const s = await api<{ fileId: string; uploadUrl: string }>(`${base}/files`, json('POST', { itemId: it.id, name: f.name, size: f.size }));
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('PUT', s.uploadUrl);
        x.setRequestHeader('Content-Type', f.type || 'application/octet-stream');
        x.setRequestHeader('x-upsert', 'false');
        x.upload.onprogress = (e) => e.lengthComputable && tick(Math.round((e.loaded / e.total) * 95));
        x.onload = () => (x.status < 300 ? resolve() : reject(new Error(`${f.name} did not upload. Try again.`)));
        x.onerror = () => reject(new Error(`${f.name} did not upload. Check your connection and try again.`));
        x.send(f);
      }).catch(async (e) => { await api(`${base}/files/${s.fileId}`, json('DELETE')).catch(() => undefined); throw e; });
      tick(98);
      setData(await api<View>(`${base}/files/${s.fileId}/confirm`, json('POST')));
    } catch (e) { toast(errText(e)); }
    finally { setUp((u) => u.filter((x) => x.name !== f.name)); }
  }
  async function remove(fid: string) { try { setData(await api<View>(`${base}/files/${fid}`, json('DELETE'))); } catch (e) { toast(errText(e)); } }
  return (
    <>
      {!full && !disabled && (
        <label className="drop" htmlFor={`f-${it.id}`} style={{ padding: 18 }}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); Array.from(e.dataTransfer.files).forEach(one); }}>
          <b>Drop files here or choose</b><div className="sub">{it.accept?.split(',').slice(0, 6).join(' ')}{(it.accept?.split(',').length ?? 0) > 6 ? ' …' : ''} · up to {it.config.maxFiles} file{it.config.maxFiles! > 1 ? 's' : ''}, {Math.min(it.config.maxMb ?? 50, 50)} MB each, 200 MB in all</div>
          <input id={`f-${it.id}`} aria-label={`Upload ${it.label}`} type="file" className="sr" multiple={(it.config.maxFiles ?? 1) > 1} accept={it.accept ?? undefined}
            onChange={(e) => { Array.from(e.target.files ?? []).forEach(one); e.target.value = ''; }} />
        </label>
      )}
      {up.map((u) => <div key={u.name} className="lrow" style={{ padding: '6px 0' }}><span style={{ flex: 1 }}>{u.name}</span><progress max={100} value={u.pct} aria-label={`Uploading ${u.name}`} style={{ width: 120 }} /><span className="ms">{u.pct >= 95 ? 'Checking…' : `${u.pct}%`}</span></div>)}
      {files.map((f) => (
        <div key={f.id} className="lrow" data-testid="file" style={{ padding: '6px 0' }}>
          <span style={{ flex: 1 }}>{f.name} <span className="ms">{size(f.size)}</span></span>
          {f.sha256 ? <span className="pill g" title={`SHA-256 ${f.sha256}`}>Fingerprinted <span className="mono">{f.sha256.slice(0, 8)}</span></span> : <span className="pill n">Checking…</span>}
          {!disabled && <button className="abtn icon del" aria-label={`Remove ${f.name}`} onClick={() => remove(f.id)}>✕</button>}
        </div>
      ))}
    </>
  );
}

function RepoBox({ it, value, onSave, disabled }: { it: Item; value?: Repo; onSave: (url: string) => Promise<unknown>; disabled: boolean }) {
  const [url, setUrl] = useState(value?.url ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setUrl(value?.url ?? ''), [value?.url]);
  if (value) return (
    <div className="lrow" data-testid="repo" style={{ padding: '6px 0' }}>
      <span style={{ flex: 1 }}><a className="lnk" href={value.url} target="_blank" rel="noreferrer">{value.fullName}</a> <span className="ms">· {value.branch} · commit <span className="mono">{value.commit.slice(0, 7)}</span></span></span>
      <span className="pill g">Found</span>{!disabled && <button className="abtn icon del" aria-label={`Remove ${it.label}`} onClick={() => onSave('')}>✕</button>}
    </div>
  );
  return (
    <>
      <form style={{ display: 'flex', gap: 8 }} onSubmit={async (e) => { e.preventDefault(); setBusy(true); setFailed(false); const ok = await onSave(url); setFailed(!ok); setBusy(false); }}>
        <input className="in" aria-label={it.label} placeholder="https://github.com/your-team/project" value={url} onChange={(e) => { setUrl(e.target.value); setFailed(false); }} disabled={disabled} />
        <button className="btn" disabled={disabled || busy || !url.trim()}>{busy ? 'Checking…' : 'Check and add'}</button>
      </form>
      {/* The reason is in the toast; this line stays so a student never thinks the repo was added when it wasn't. */}
      {failed && <p className="ms" role="alert" data-testid="repo-error" style={{ color: 'var(--red, #c0392b)', margin: '6px 0 0' }}>Not added yet. Check the link is public and try again.</p>}
    </>
  );
}

/** Saves when you pause typing or leave the box. */
function TextBox({ it, value, onSave, disabled }: { it: Item; value: string; onSave: (v: string) => Promise<unknown>; disabled: boolean }) {
  const [text, setText] = useState(value);
  const [state, setState] = useState('');
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const last = useRef(value);
  useEffect(() => { if (document.activeElement?.getAttribute('aria-label') !== it.label) { setText(value); last.current = value; } }, [value, it.label]);
  const save = async (x: string) => { clearTimeout(t.current); if (x === last.current) return; last.current = x; setState('Saving…'); const ok = await onSave(x); setState(ok ? 'Saved' : ''); };
  const change = (x: string) => { setText(x); setState(''); clearTimeout(t.current); t.current = setTimeout(() => save(x), 900); };
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const props = { className: 'in', 'aria-label': it.label, value: text, disabled, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(e.target.value), onBlur: () => save(text) };
  return (
    <>
      {it.kind === 'text' && it.config.long ? <textarea rows={6} {...props} /> : <input type={it.kind === 'url' ? 'url' : 'text'} placeholder={it.kind === 'url' ? 'https://' : ''} {...props} />}
      <div className="ch"><span className="ms">{state}</span>{it.kind === 'text' && <span className={`ms ${it.config.maxWords && words > it.config.maxWords ? 't-r' : ''}`}>{words}{it.config.maxWords ? ` / ${it.config.maxWords}` : ''} words</span>}</div>
    </>
  );
}

/** Team parts (BR-10): list the parts, each member claims at least one. Saves as you go. */
function Parts({ v, onSave }: { v: View; onSave: (p: { id?: string; name: string; ownerId: string | null }[]) => Promise<View | null> }) {
  const [rows, setRows] = useState(v.parts.map(({ id, name, ownerId }) => ({ id, name, ownerId })) as { id?: string; name: string; ownerId: string | null }[]);
  const [dirty, setDirty] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { if (!dirty) setRows(v.parts.map(({ id, name, ownerId }) => ({ id, name, ownerId }))); }, [v.parts, dirty]);
  const me = v.members.find((m) => m.you)!;
  const change = (next: typeof rows, now = false) => {
    setRows(next); setDirty(true); clearTimeout(t.current);
    if (next.some((r) => r.name.trim().length < 2)) return;
    t.current = setTimeout(async () => { const d = await onSave(next.map((r) => ({ ...r, name: r.name.trim() }))); if (d) setDirty(false); }, now ? 0 : 800);
  };
  return (
    <section className="card hcard" data-testid="parts">
      <div className="ch"><h2>Who built what</h2><span className="ms">{v.members.length} members</span></div>
      <p className="sub" style={{ margin: 0 }}>List the parts of your project and claim the ones you built. Everyone claims at least one. Your faculty see who built what when they review the marks.</p>
      {rows.map((r, i) => (
        <div key={r.id ?? `n${i}`} data-testid="part" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) minmax(0,1.2fr) 36px', gap: 8 }}>
          <input className="in" aria-label={`Part ${i + 1} name`} placeholder="e.g. Login and accounts API" value={r.name} disabled={!v.canEdit} onChange={(e) => change(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <select className="in" aria-label={`Part ${i + 1} owner`} value={r.ownerId ?? ''} disabled={!v.canEdit} onChange={(e) => change(rows.map((x, j) => (j === i ? { ...x, ownerId: e.target.value || null } : x)), true)}>
            <option value="">No one yet</option>{v.members.map((m) => <option key={m.id} value={m.id}>{m.you ? `Me (${m.name})` : m.name}</option>)}
          </select>
          <button className="abtn icon del" aria-label={`Remove part ${i + 1}`} disabled={!v.canEdit} onClick={() => change(rows.filter((_, j) => j !== i), true)}>✕</button>
        </div>
      ))}
      {v.canEdit && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => change([...rows, { name: '', ownerId: me.id }])}>+ Add a part I built</button>}
    </section>
  );
}

// ---------------- the receipt ----------------
function Receipt({ v, base, setData }: { v: View; base: string; setData: (d: View) => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [dispute, setDispute] = useState<Part | null>(null);
  const r = v.receipt!;
  const text = [`ProjX receipt ${r.code}`, v.assessment.title, `Received ${r.submittedAtText} by ${r.submittedBy}`, r.late ? `Late by ${r.lateDays} day(s), ${r.penaltyPct}% penalty` : 'On time',
    ...r.files.map((f) => `${f.name} SHA-256 ${f.sha256}`), ...r.answers.filter((a) => a.kind === 'repo').map((a) => `${(a.value as Repo).fullName} @ ${(a.value as Repo).commit}`), `Fingerprint ${r.fingerprint}`].join('\n');
  async function replace() {
    if (!await confirm(`Your current receipt (${r.code}) stays valid until you submit again.${v.assessment.window.state === 'late' ? ' The new version will be marked late.' : ''}`, 'Replace submission')) return;
    try { setData(await api<View>(`${base}/replace`, json('POST'))); } catch (e) { toast(errText(e)); }
  }
  async function review(p: Part, body: unknown) {
    try { setData(await api<View>(`${base}/parts/${p.id}/review`, json('POST', body))); setDispute(null); toast((body as { verdict: string }).verdict === 'confirm' ? 'Claim confirmed' : 'Dispute sent to your team and faculty'); }
    catch (e) { toast(errText(e)); }
  }
  const ev = v.evaluation;
  const { data: viva, reload: reloadViva } = useApi<VivaInfo>(`/v1/student/assessments/${v.assessment.id}/viva`);
  // The viva opens when the evaluation ends: check again only when its state really changes (not on first render, which
  // useApi already loads; every extra request made the step appear later, since only the newest answer is shown).
  const evKey = `${ev?.state}:${ev?.checks}`;
  const lastKey = useRef(evKey);
  useEffect(() => { if (lastKey.current !== evKey) { lastKey.current = evKey; reloadViva(); } }, [evKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const vs = viva?.enabled ? viva.session : undefined;
  const vivaStep: [string, 'd' | 'c' | 'f' | '', string][] = !viva?.enabled ? [] : [['AI viva',
    vs?.status === 'done' ? 'd' : vs?.status === 'missed' ? 'f' : vs?.status === 'open' || vs?.status === 'in_progress' ? 'c' : '',
    vs?.status === 'done' ? 'Done. Your answers are saved and marked from the transcript.'
      : vs?.status === 'missed' ? 'Missed: the window closed before it was taken.'
      : vs?.status === 'open' ? `Ready: take it before ${vivaWhen(vs.closesAt)}. About ${viva.lengthMin} minutes, ${viva.questions} spoken questions.`
      : vs?.status === 'in_progress' ? 'Started: rejoin to finish it.'
      : 'Pending. Opens as soon as the AI evaluation is done.']];
  const steps: [string, 'd' | 'c' | 'f' | '', string][] = [
    ['Received', 'd', r.submittedAtText],
    ['File check', v.processing === 'failed' ? 'f' : v.processing === 'received' ? 'c' : 'd', v.processing === 'failed' ? (v.processingNote ?? 'Failed') : v.processing === 'received' ? 'Checking your files…' : 'Every file is readable and matches its fingerprint'],
    ['AI evaluation', ev?.state === 'done' ? 'd' : v.processing === 'waiting_checks' ? 'c' : '',
      ev?.state === 'done' ? 'Done. Every criterion is marked, with a reason and quotes from your work.'
        : ev?.state === 'running' ? `Evaluating: ${ev.done} of ${ev.total} criteria (${ev.pct}%)`
        : ev?.state === 'queued' ? `In the queue: #${ev.position}. ${ev.running} of ${ev.cap} evaluations are running now.`
        : ev?.state === 'failed' ? 'Something went wrong. It will be tried again.'
        : 'Queued. AI marks your work against your faculty’s standard, one criterion at a time.'],
    ['Plagiarism and copying checks', ev?.checks === 'done' ? 'd' : ev?.state === 'done' ? 'c' : '',
      ev?.checks === 'done' ? 'Done: web sources, other projects in your batch, code and references. You see the results with your marks.'
        : ev?.state === 'done' ? 'Checking your work against web sources, other projects in your batch, and your references…'
        : 'Runs after the AI evaluation.'],
    ...vivaStep,
    ['Results', ev?.published ? 'd' : ev?.state === 'done' ? 'c' : '', ev?.published ? 'Published. Open Grades to see your marks and the reasons.'
      : `Your faculty check the marks${viva?.enabled ? ', combine the AI evaluation with your viva' : ''} and publish them. You’ll get an email.`],
  ];
  return (
    <div className="split">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card hcard" data-testid="receipt">
          <div className="ch"><h2>Receipt</h2><span className={`pill ${r.late ? 'a' : 'g'}`}>{r.late ? `Late · ${r.lateDays} day${r.lateDays > 1 ? 's' : ''} · ${r.penaltyPct}% off` : 'On time'}</span></div>
          <div className="facts" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            <div><span>Receipt</span><b className="mono" data-testid="receipt-code">{r.code}</b></div>
            <div><span>Received</span><b>{r.submittedAtText}</b></div>
            <div><span>Submitted by</span><b>{r.submittedBy}</b></div>
            {r.number > 1 && <div><span>Version</span><b>{r.number}</b></div>}
          </div>
          {r.files.map((f, i) => <div key={i} className="lrow" style={{ padding: '6px 0' }}><span style={{ flex: 1 }}>{f.name} <span className="ms">{size(f.size)} · {f.label}</span></span><span className="ms mono" title={f.sha256}>SHA-256 {f.sha256.slice(0, 16)}…</span></div>)}
          {r.answers.map((a, i) => (
            <div key={i} className="lrow" style={{ padding: '6px 0' }}><span style={{ flex: 1 }}><span className="ms">{a.label}: </span>
              {a.kind === 'repo' ? <>{(a.value as Repo).fullName} <span className="ms mono">@ {(a.value as Repo).commit.slice(0, 12)}</span></> : a.kind === 'url' ? <a className="lnk" href={a.value as string} target="_blank" rel="noreferrer">{a.value as string}</a> : <span>{(a.value as string).slice(0, 140)}{(a.value as string).length > 140 ? '…' : ''}</span>}</span></div>
          ))}
          <div className="ms mono" style={{ wordBreak: 'break-all' }}>Fingerprint {r.fingerprint}</div>
          <div className="acts" style={{ justifyContent: 'flex-start' }}>
            <button className="btn" onClick={() => { navigator.clipboard?.writeText(text); toast('Receipt copied'); }}>Copy receipt</button>
            {v.replace?.allowed && <button className="btn" onClick={replace}>Replace submission{v.replace.left === 1 ? ' (1 left)' : ''}</button>}
          </div>
          {v.replace && !v.replace.allowed && v.replace.why && <p className="ms" style={{ margin: 0 }}>{v.replace.why}</p>}
          {v.replace?.allowed && <p className="ms" style={{ margin: 0 }}>You can replace your submission once, before the deadline.</p>}
          <p className="ms" style={{ margin: 0 }}>A copy was emailed to {v.members.length > 1 ? 'everyone on your team' : 'you'}. Keep it as proof.</p>
        </section>
        {v.assessment.mode === 'team' && (
          <section className="card hcard" data-testid="claims">
            <h2>Who built what</h2>
            <p className="sub" style={{ margin: 0 }}>Check your teammates’ claims{v.claimWindowEndsAt ? ` by ${when(v.claimWindowEndsAt)}` : ''}. If one is wrong, dispute it and your faculty will decide.</p>
            {v.parts.map((p) => {
              const mine = p.reviews.find((x) => x.byYou);
              return (
                <div key={p.id} className="lrow" data-testid="claim" style={{ padding: '8px 0', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ flex: 1, minWidth: 200 }}><b>{p.name}</b> <span className="ms">· {p.yours ? 'You' : p.ownerName ?? 'No owner'}</span>
                    {p.reviews.map((x) => <div key={x.id} className="ms">{x.verdict === 'confirm' ? `✓ Confirmed by ${x.byYou ? 'you' : x.by}` : `Disputed by ${x.byYou ? 'you' : x.by}: “${x.reason}”`}{x.resolution ? ` · ${x.resolution}` : ''}</div>)}</span>
                  {p.disputed ? <span className="pill r">Disputed</span> : p.reviews.some((x) => x.verdict === 'confirm') ? <span className="pill g">Confirmed</span> : null}
                  {p.canReview && mine?.verdict !== 'confirm' && <button className="abtn" onClick={() => review(p, { verdict: 'confirm' })}>Confirm</button>}
                  {p.canReview && mine?.verdict !== 'dispute' && <button className="abtn del" onClick={() => setDispute(p)}>Dispute</button>}
                </div>
              );
            })}
          </section>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card hcard" data-testid="processing"><h2>What happens next</h2>
          <div className="trail">{steps.map(([t, s, d]) => <div key={t}><i className={s === 'd' ? '' : s === 'c' ? 'o' : ''} style={s === 'f' ? { background: 'var(--r)' } : s === '' ? { opacity: 0.35 } : undefined} />
            <p style={{ margin: 0 }}><b>{t}{s === 'd' ? ' ✓' : ''}</b><span className={s === 'f' ? 't-r' : ''}>{d}</span></p></div>)}</div>
          {v.processing === 'failed' && <p className="t-r" style={{ margin: 0 }}>Please replace your submission and upload the file again.</p>}
          {ev && ev.state === 'running' && <div data-testid="eval-progress"><progress max={100} value={ev.pct} aria-label="AI evaluation progress" style={{ width: '100%' }} /><div className="ms">AI evaluation {ev.pct}%</div></div>}
          {(vs?.status === 'open' || vs?.status === 'in_progress') && <Link className="btn p" href={`/student/assessments/${v.assessment.id}/viva`} data-testid="receipt-viva" onClick={() => { void api('/v1/student/viva-setup/head', json('POST', { assessmentId: v.assessment.id })).catch(() => null); }}>{vs.status === 'in_progress' ? 'Rejoin your viva' : 'Take your AI viva'}</Link>}
          {ev?.published && <a className="btn p" href={`/student/grades/${v.assessment.id}`}>Check results</a>}
        </section>
      </div>
      {dispute && <DisputeModal part={dispute} onClose={() => setDispute(null)} onSend={(reason) => review(dispute, { verdict: 'dispute', reason })} />}
      {node}
    </div>
  );
}

function DisputeModal({ part, onClose, onSend }: { part: Part; onClose: () => void; onSend: (r: string) => void }) {
  const [r, setR] = useState('');
  return (
    <Modal title="Dispute this claim" onClose={onClose}>
      <p className="sub" style={{ marginTop: 0 }}>{part.ownerName} claims “{part.name}”. Your team and your faculty will see your reason, and your faculty will decide.</p>
      <textarea className="in" rows={3} aria-label="What is wrong with this claim?" placeholder="What is wrong with this claim?" value={r} onChange={(e) => setR(e.target.value)} />
      <div className="acts" style={{ marginTop: 14 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn dfill" disabled={r.trim().length < 5} onClick={() => onSend(r.trim())}>Send dispute</button></div>
    </Modal>
  );
}

/** One thing to submit: a file upload, a repository, a link or a written answer. */
function ItemCard({ it, v, base, setData, call }: { it: Item; v: View; base: string; setData: (d: View) => void; call: (path: string, method: string, body?: unknown) => Promise<View | null> }) {
  return (
    <section className="card hcard" data-testid="item">
      <div className="ch"><h2>{it.label}</h2><span className="ms">{it.required ? 'Required' : 'Optional'}</span></div>
      {it.help && <p className="sub" style={{ margin: 0 }}>{it.help}</p>}
      {it.kind === 'file' && <Files it={it} v={v} base={base} setData={setData} disabled={!v.canEdit} />}
      {it.kind === 'repo' && <RepoBox it={it} value={v.answers[it.id] as Repo | undefined} onSave={(url) => call(`/repo/${it.id}`, 'PUT', { url })} disabled={!v.canEdit} />}
      {(it.kind === 'url' || it.kind === 'text') && <TextBox it={it} value={(v.answers[it.id] as string | undefined) ?? ''} onSave={(value) => call(`/answers/${it.id}`, 'PUT', { value })} disabled={!v.canEdit} />}
    </section>
  );
}
