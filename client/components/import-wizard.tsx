'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { json, waitForJob } from '@/lib/hooks';
import { Drawer, Field, errText, useToast } from './ui';

type Kind = 'students' | 'staff';
interface FieldDef { key: string; label: string; required: boolean }
interface Upload { id: string; headers: string[]; preview: Record<string, string>[]; columnMap: Record<string, string | null>; fields: FieldDef[]; rows: number }
interface Checked { id: string; status: string; totals: { rows: number; valid: number; invalid: number; added?: number }; invalid: { id: string; rowNo: number; values: Record<string, string>; errors: { field: string; message: string }[] }[]; skipped: number; fields: FieldDef[] }

const STEPS = ['Upload', 'Match columns', 'Check rows', 'Import'];

/** Import wizard (F-PROG-03/09): Upload → Match columns → Check rows → Import. */
export function ImportWizard({ batches, onClose, onDone }: { batches: string[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<Kind>('students');
  const [batch, setBatch] = useState(batches[0] ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [up, setUp] = useState<Upload | null>(null);
  const [map, setMap] = useState<Record<string, string | null>>({});
  const [chk, setChk] = useState<Checked | null>(null);
  const [fix, setFix] = useState<Record<string, Record<string, string>>>({});
  const [invite, setInvite] = useState(true);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const run = async (label: string, fn: () => Promise<void>) => { setErr(''); setBusy(label); try { await fn(); } catch (e) { setErr(errText(e)); } finally { setBusy(''); } };
  const load = async (id: string) => setChk(await api<Checked>(`/v1/programme/imports/${id}`));

  const upload = () => run('Uploading…', async () => {
    const fd = new FormData(); fd.append('file', file!); fd.append('kind', kind); if (kind === 'students') fd.append('batch', batch);
    const u = await api<Upload>('/v1/programme/imports', { method: 'POST', body: fd });
    setUp(u); setMap(u.columnMap); setStep(2);
  });
  const check = () => run('Checking rows…', async () => {
    await waitForJob(await api<{ queue: string; jobId: string }>(`/v1/programme/imports/${up!.id}/columns`, json('PUT', { columnMap: map })));
    await load(up!.id); setStep(3);
  });
  const saveFix = (rowId: string) => run('Re-checking…', async () => {
    await waitForJob(await api<{ queue: string; jobId: string }>(`/v1/programme/imports/${up!.id}/rows/${rowId}`, json('PATCH', fix[rowId] ?? {})));
    await load(up!.id);
  });
  const skip = (rowId: string) => run('Skipping…', async () => { await api(`/v1/programme/imports/${up!.id}/rows/${rowId}/skip`, json('POST')); await load(up!.id); });
  const commit = () => run('Importing…', async () => {
    const out = await waitForJob<{ added: number; skipped: number }>(await api<{ queue: string; jobId: string }>(`/v1/programme/imports/${up!.id}/commit`, json('POST', { sendInvites: invite })));
    toast(`${out.added} ${kind === 'students' ? 'students' : 'staff'} imported${out.skipped ? `, ${out.skipped} skipped` : ''}`);
    onDone(); onClose();
  });

  const ready = chk && chk.invalid.length === 0;
  return (
    <Drawer title={`Import ${kind}`} sub={STEPS[step - 1]} onClose={onClose}
      footer={<>
        <button className="btn" onClick={() => (step > 1 && step < 3 ? setStep(step - 1) : onClose())} disabled={!!busy}>{step > 1 && step < 3 ? 'Back' : 'Cancel'}</button>
        {step === 1 && <button className="btn p" disabled={!file || !!busy} onClick={upload}>{busy || 'Upload'}</button>}
        {step === 2 && <button className="btn p" disabled={!!busy} onClick={check}>{busy || 'Check rows'}</button>}
        {step === 3 && <button className="btn p" disabled={!ready || !!busy} onClick={() => setStep(4)}>{busy || (ready ? 'Continue' : `${chk?.invalid.length} rows to fix`)}</button>}
        {step === 4 && <button className="btn p" disabled={!!busy} onClick={commit}>{busy || `Import ${chk?.totals.valid ?? 0} ${kind}`}</button>}
      </>}>
      <div className="wsteps" aria-label={`Step ${step} of 4`}>{STEPS.map((s, i) => <div key={s} className={i + 1 < step ? 'd' : i + 1 === step ? 'c' : ''}><i /><span>{s}</span></div>)}</div>
      {err && <div className="banner warn" role="alert"><span>{err}</span></div>}

      {step === 1 && (
        <>
          <div className="seg" role="radiogroup" aria-label="What are you importing?">
            {(['students', 'staff'] as Kind[]).map((k) => <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'students' ? 'Students' : 'Faculty'}</button>)}
          </div>
          {kind === 'students' && <Field label="Add them to section" id="imp-batch"><select id="imp-batch" className="in" value={batch} onChange={(e) => setBatch(e.target.value)}>{batches.map((b) => <option key={b}>{b}</option>)}</select></Field>}
          <label className="drop" htmlFor="imp-file">
            <b>{file ? file.name : 'Choose a .csv or .xlsx file'}</b>
            <div className="ms">{kind === 'students' ? 'Columns: name, email, roll number' : 'Columns: name, email'} · up to 10 MB</div>
            <input id="imp-file" type="file" accept=".csv,.xlsx" className="sr" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <a className="lnk" download={`projx-${kind}-template.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(kind === 'students' ? 'Name,Email,Roll number\nAarav Shah,aarav.shah@demo.projx.in,CS21B201\n' : 'Name,Email\nProf. Meena Pillai,meena.pillai@demo.projx.in\n')}`}>Download a template</a>
        </>
      )}

      {step === 2 && up && (
        <>
          <p className="sub" style={{ margin: 0 }}>{up.rows} rows found. We matched the columns we recognised. Check them below.</p>
          {up.fields.map((f) => (
            <Field key={f.key} label={`${f.label}${f.required ? '' : ' (optional)'}`} id={`map-${f.key}`}>
              <select id={`map-${f.key}`} className="in" value={map[f.key] ?? ''} onChange={(e) => setMap({ ...map, [f.key]: e.target.value || null })}>
                <option value="">Not in this file</option>{up.headers.map((h) => <option key={h}>{h}</option>)}
              </select>
            </Field>
          ))}
          <div className="ms">Example: {up.fields.map((f) => (map[f.key] ? up.preview[0]?.[map[f.key]!] : null)).filter(Boolean).join(' · ')}</div>
        </>
      )}

      {step === 3 && chk && (
        <>
          <div className="grid g3">
            <div className="card stat"><b>{chk.totals.rows}</b><span>Rows</span></div>
            <div className="card stat"><b className="t-g">{chk.totals.rows - chk.invalid.length - chk.skipped}</b><span>Ready</span></div>
            <div className="card stat"><b className={chk.invalid.length ? 't-r' : ''}>{chk.invalid.length}</b><span>To fix</span></div>
          </div>
          {chk.invalid.length === 0 ? <div className="banner"><span>Every row is ready{chk.skipped ? ` (${chk.skipped} skipped)` : ''}.</span></div> : chk.invalid.map((r) => (
            <div className="card" key={r.id} data-testid="bad-row" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="ch"><b>Row {r.rowNo}: {r.values.name || 'no name'}</b><button className="abtn" onClick={() => skip(r.id)}>Skip row</button></div>
              {r.errors.map((e, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <Field label={e.message} id={`fix-${r.id}-${e.field}`}>
                    <input id={`fix-${r.id}-${e.field}`} defaultValue={r.values[e.field] ?? ''} onChange={(ev) => setFix({ ...fix, [r.id]: { ...fix[r.id], [e.field]: ev.target.value } })} style={{ minWidth: 260 }} />
                  </Field>
                </div>
              ))}
              <div><button className="btn" disabled={!!busy || !fix[r.id]} onClick={() => saveFix(r.id)}>Save fix</button></div>
            </div>
          ))}
        </>
      )}

      {step === 4 && chk && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <b>{chk.totals.rows - chk.skipped} {kind} ready{kind === 'students' ? ` for ${batch}` : ''}</b>
          <label className="tog"><input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} /><span />Create accounts and send invite emails</label>
          <p className="ms" style={{ margin: 0 }}>{invite ? 'Each person gets an email and can sign in straight away.' : kind === 'students' ? 'Students are added to the roster only. They cannot sign in until you send invites.' : 'Faculty are added but get no email yet.'}</p>
          <p className="ms" style={{ margin: 0 }}>You can undo this import later from Recent imports.</p>
        </div>
      )}
    </Drawer>
  );
}
