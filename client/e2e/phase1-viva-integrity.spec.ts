import { expect, test, type Page } from '@playwright/test';
import * as XLSX from 'xlsx';
import { readFileSync, writeFileSync } from 'node:fs';
import { API, loggedIn, sessionFor, useRole } from './helpers';

/**
 * Phase 1 rest (6 Dec 2026), end to end on localhost (API :4000, web :3000):
 * viva settings → a student submits (with references and code) → integrity checks → practice viva → the real viva
 * (typed answers: the browser's speech recognition is switched off so the run needs no microphone) → two-model
 * viva marking + authorship light → faculty calibration → NBA / NAAC / LMS exports → the student's viva + overall mark.
 * Works with or without AI keys: offline, viva marking falls back to "needs your mark" and faculty give one.
 */
const RUN = Date.now().toString(36);
const BATCH = `Viva E2E ${RUN}`;
const S1 = `ve1.${RUN}`;
test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);
test.use({ permissions: ['microphone', 'camera'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

async function call<T = any>(local: string, method: string, path: string, body?: unknown): Promise<T> {
  const s = await sessionFor(local);
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j)}`);
  return j as T;
}
async function until<T>(fn: () => Promise<T | null | undefined | false>, ms = 300_000, every = 3000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, every)); }
}
/** No speech recognition in the test browser: the viva page falls back to typed answers. */
const noSpeech = (p: Page) => p.addInitScript(() => { delete (window as any).webkitSpeechRecognition; delete (window as any).SpeechRecognition; (window as any).speechSynthesis.speak = () => undefined; });

let fac: Page;
let assessmentId = '';
const REPORT = `Invoice extraction pilot. The finance office processes about three hundred supplier invoices every month and staff spend roughly twenty hours typing totals into the ledger by hand.
Our pipeline sends each invoice to a language model and checks the totals against the line items before saving anything.

References
[1] LeCun, Y., Bengio, Y. and Hinton, G. (2015). Deep learning. Nature, 521, 436-444. https://doi.org/10.1038/nature14539
[2] Imaginary, Q. et al. (2024). "A completely invented study of invoice robots that does not exist anywhere." Journal of Nothing. https://doi.org/10.99999/made.up.2024
`;

test.beforeAll(async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  fac = await loggedIn(browser, 'r.menon', '/faculty');
});

test('login page: university SSO is off until configured, codes still work', async ({ page }) => {
  await page.goto('/login');
  const sso = page.getByTestId('sso-google');
  if (process.env.NEXT_PUBLIC_SSO_PROVIDER === 'google') await expect(sso).toBeEnabled();
  else await expect(sso).toBeDisabled();
  await expect(page.getByLabel('University email')).toBeVisible();
});

test('faculty set up an assessment with the AI viva on: question types, evaluation follow-ups, difficulty, guidance', async () => {
  const file = `test-results/students-${RUN}.xlsx`;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Name', 'Email', 'University ID', 'Admission number', 'Gender'], [`Vani Viva ${RUN}`, `${S1}@demo.projx.in`, `VE${RUN}1`, 'ADM1', 'Female']]), 'Students');
  writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  await fac.getByRole('button', { name: '+ Add a batch' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Add a batch of students' });
  await dlg.getByLabel('Course').selectOption({ label: 'CS4101 Capstone' });
  await dlg.getByLabel('Batch name').fill(BATCH);
  await dlg.locator('#b-file').setInputFiles(file);
  await dlg.getByRole('button', { name: 'Check file' }).click();
  await dlg.getByRole('button', { name: 'Add 1 students' }).click();
  await expect(fac.getByRole('status').filter({ hasText: /1 student added/ })).toBeVisible();

  const courses = await call<{ items: { id: string; code: string }[] }>('r.menon', 'GET', '/v1/faculty/courses/manage').catch(() => null);
  const courseId = courses?.items.find((c) => c.code === 'CS4101')?.id;
  const a = await call('r.menon', 'POST', '/v1/assessments', { courseId, title: `Viva E2E ${RUN}` });
  assessmentId = a.id;
  const full = await call('r.menon', 'GET', `/v1/assessments/${assessmentId}`);
  const batch = full.sections.find((s: { name: string }) => s.name === BATCH);
  await call('r.menon', 'PATCH', `/v1/assessments/${assessmentId}`, { mode: 'individual', brief: 'Build an invoice extraction pipeline and evaluate it.', opensAt: new Date(Date.now() - 36e5).toISOString(), dueAt: new Date(Date.now() + 48 * 36e5).toISOString(), sectionIds: [batch.id] });
  const cos = full.cos.filter((c: { status: string }) => c.status === 'approved');
  await call('r.menon', 'PUT', `/v1/assessments/${assessmentId}/rubric`, { totalMarks: 10, criteria: [
    { name: 'Problem and business case', description: 'Who it helps and how much time it saves', weightPct: 50, courseOutcomeId: cos[0]?.id ?? null, levels: null },
    { name: 'Evaluation', description: 'Accuracy measured on real samples', weightPct: 50, courseOutcomeId: cos[1]?.id ?? cos[0]?.id ?? null, levels: null }] });
  await call('r.menon', 'PUT', `/v1/assessments/${assessmentId}/deliverables`, { items: [{ kind: 'text', label: 'Report', help: '', required: true, config: { long: true, maxWords: null } }] });

  // Viva settings in the builder (UI).
  await fac.goto(`/faculty/assessments/${assessmentId}`);
  const vs = fac.getByTestId('viva-settings');
  await vs.getByRole('checkbox').check();
  await vs.getByLabel('Open for (after submitting)').selectOption('24');
  await vs.getByLabel('Questions', { exact: true }).selectOption('4');
  await vs.getByLabel(/Your own viva questions/).fill('Why did you check totals against line items?');
  // F-VIVA-05: question types, follow-ups on what the evaluation found unclear, difficulty and guidance.
  await vs.getByTestId('viva-focus').getByLabel('Underlying concepts').check();
  await vs.getByTestId('viva-focus').getByLabel('Sources and AI tools used').uncheck();
  await expect(vs.getByTestId('viva-clarify')).toBeChecked();
  await vs.getByLabel('Difficulty').selectOption('probing');
  await vs.getByLabel('Follow-ups after a vague answer').selectOption('2');
  await vs.getByLabel('Guidance for the AI examiner').fill('Focus on how the totals check works. Keep the English simple.');
  await vs.getByRole('button', { name: 'Save viva settings' }).click();
  await expect(fac.getByRole('status').filter({ hasText: 'Viva settings saved' })).toBeVisible();
  const saved = await call('r.menon', 'GET', `/v1/assessments/${assessmentId}`);
  expect(saved.viva).toMatchObject({ enabled: true, windowHours: 24, questions: 4, bank: ['Why did you check totals against line items?'], difficulty: 'probing', followUps: 2, instructions: 'Focus on how the totals check works. Keep the English simple.' });
  expect(saved.viva.focus).toContain('concepts');
  expect(saved.viva.focus).not.toContain('sources');
  await call('r.menon', 'POST', `/v1/assessments/${assessmentId}/publish`);
});

test('the student submits, waits on the viva page while the AI evaluates, then "Take up your viva" pops up', async ({ browser }) => {
  test.setTimeout(600_000);
  const p = await loggedIn(browser, S1, `/student/assessments/${assessmentId}`);
  await expect(p.getByTestId('viva-card')).toContainText('As soon as your work is submitted and the AI has read it');
  await p.getByTestId('primary-action').click();
  await p.getByLabel('Report').fill(REPORT);
  await p.getByLabel('Report').blur();
  await expect(p.getByText(/By submitting, you confirm this is (your|your team’s) own work/)).toBeVisible(); // Submit records the declaration (F-SUB-01, 5 Dec 2026)
  await p.getByRole('button', { name: 'Submit', exact: true }).click();
  // F-VIVA-05: straight to the viva page, which waits for the AI evaluation and then pops up the viva.
  await expect(p).toHaveURL(new RegExp(`/student/assessments/${assessmentId}/viva`));
  await expect(p.getByTestId('viva-waiting').or(p.getByTestId('viva-popup'))).toBeVisible({ timeout: 60_000 }); // the first load can compile the page in dev
  const popup = p.getByTestId('viva-popup');
  await expect(popup).toBeVisible({ timeout: 480_000 });
  await expect(popup).toContainText(`Take up your viva for Viva E2E ${RUN}`);
  const ev = await call('r.menon', 'GET', `/v1/assessments/${assessmentId}/results`);
  expect(ev.rows.length).toBe(1); // the evaluation ran before the viva opened
  await p.getByTestId('viva-later').click(); // taken later in this run, after the practice
  await expect(popup).toBeHidden();
  // The AI viva is a step of every flow: home card and assessment page show Submit → AI evaluation → AI viva → Results.
  await p.goto('/student');
  const card = p.getByTestId('assessment-card').filter({ hasText: `Viva E2E ${RUN}` });
  await expect(card.getByTestId('journey')).toContainText('AI viva');
  await expect(card.getByTestId('card-viva')).toHaveText(/Take AI viva/);
  await p.goto(`/student/assessments/${assessmentId}/submit`);
  await expect(p.getByText(/^AI viva/).first()).toBeVisible();
  await expect(p.getByText(/Ready: take it before/)).toBeVisible();
  await expect(p.getByTestId('receipt-viva')).toBeVisible();
  await p.goto(`/student/assessments/${assessmentId}`);
  await expect(p.getByTestId('viva-card')).toContainText('Open now');
  await expect(p.getByTestId('viva-practice')).toBeVisible();
  const v = await call(S1, 'GET', `/v1/student/assessments/${assessmentId}/viva`);
  expect(v.session.status).toBe('open');
  expect(new Date(v.session.closesAt).getTime() - new Date(v.session.opensAt).getTime()).toBe(24 * 36e5); // from when it opened, not from submitting
  const fv = await until(async () => (await call<{ items: { questions: { text: string; about?: string }[] }[] }>('r.menon', 'GET', `/v1/assessments/${assessmentId}/vivas`)).items.find((x) => x.questions.length));
  expect(fv.questions[0]!.text).toBe('Why did you check totals against line items?'); // the faculty's own question first
  for (const q of fv.questions) expect(q.text).not.toMatch(/\b(marks?|score[sd]?|evaluation|rubric)\b|\d+\s*\/\s*\d+/i); // nothing about marks
});

test('practice viva: unmarked, separate from the real one', async ({ browser }) => {
  const p = await loggedIn(browser, S1, `/student/assessments/${assessmentId}/viva?practice=1`);
  test.skip((await call(S1, 'GET', `/v1/student/assessments/${assessmentId}/viva`)).mode === 'live', 'Live Gemini voice needs a person; this run covers browser voice mode');
  await noSpeech(p); await p.reload();
  await expect(p.getByRole('heading', { name: 'Practice viva' })).toBeVisible();
  await p.getByTestId('viva-agree').click();
  await p.getByTestId('viva-begin').click();
  for (let i = 0; i < 3; i++) {
    await expect(p.getByTestId('viva-question')).toBeVisible();
    await p.getByLabel('Your answer').fill(`Practice answer ${i + 1} about the invoice pipeline.`);
    await p.getByTestId('viva-next').click();
  }
  await expect(p.getByRole('heading', { name: 'Practice done' })).toBeVisible();
  const real = await call(S1, 'GET', `/v1/student/assessments/${assessmentId}/viva`);
  expect(real.session.status).toBe('open'); // the real viva is untouched
  expect(real.practiceStatus).toBe('done');
});

test('viva setup from the top bar: meet-style lobby, dummy viva, "completed" pop-up, then paused for the day', async ({ browser }) => {
  const p = await loggedIn(browser, S1, '/student');
  await noSpeech(p);
  await p.getByTestId('topbar-viva-setup').click();
  await expect(p).toHaveURL(/\/student\/viva-setup/);
  await expect(p.getByRole('navigation', { name: 'Main' })).not.toContainText('Viva setup'); // top bar, not the side bar
  await expect(p.getByTestId('you-tile')).toBeVisible();
  await expect(p.getByTestId('setup-join')).toContainText('AI Examiner');
  await expect(p.getByTestId('examiner-mic-lobby')).toBeVisible();
  await p.getByRole('button', { name: 'Settings' }).click();
  await p.getByTestId('setup-settings').getByLabel('I answer by').selectOption('type');
  await p.getByTestId('dummy-start').click();
  await expect(p.getByTestId('dummy-call')).toBeVisible();
  await expect(p.getByTestId('examiner-tile')).toContainText('AI Examiner');
  for (let i = 0; i < 3; i++) {
    await expect(p.getByTestId('dummy-question')).toBeVisible();
    await p.getByLabel('Your answer').fill(`Dummy answer ${i + 1}`);
    await p.getByTestId('dummy-next').click();
  }
  const pop = p.getByTestId('dummy-done-popup');
  await expect(pop).toBeVisible({ timeout: 30_000 });
  await expect(pop).toContainText('Hop on to your actual viva');
  await expect(pop.getByTestId('open-vivas')).toContainText(`Viva E2E ${RUN}`);
  await expect(pop.getByTestId('popup-go-viva')).toHaveAttribute('href', `/student/assessments/${assessmentId}/viva`);
  await p.getByRole('button', { name: 'Close' }).click();
  await expect(p.getByTestId('setup-paused')).toBeVisible();
  await p.reload();
  await expect(p.getByTestId('setup-paused')).toContainText('Dummy viva done for today'); // kept on the server
  await expect(p.getByTestId('dummy-start')).toHaveCount(0);
  const again = await fetch(`${API}/v1/student/viva-setup/start`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${(await sessionFor(S1)).access_token}` }, body: '{}' });
  expect(again.status).toBe(409); // once a day
});

test('the real viva: consent, device check, four questions (the faculty’s own first), then done', async ({ browser }) => {
  const p = await loggedIn(browser, S1, `/student/assessments/${assessmentId}/viva`);
  await noSpeech(p); await p.reload();
  await p.getByTestId('viva-agree').click();
  await expect(p.getByTestId('viva-check')).toBeVisible();
  await p.getByTestId('viva-begin').click();
  await expect(p.getByTestId('viva-question')).toHaveText('Why did you check totals against line items?');
  const answers = [
    'Because the model sometimes misreads a total, so we add up the line items and flag the invoice for a person when they differ by more than one rupee.',
    'We tested on thirty real invoices: totals were right on twenty seven, so ninety percent, and vendor names on twenty eight.',
    'The hardest choice was the confidence threshold; we picked 0.6 after trying 0.5 and 0.8 on the same thirty invoices.',
    'Next I would extract line items properly, because right now we only read the total and the vendor.',
  ];
  for (const a of answers) { await p.getByLabel('Your answer').fill(a); await p.getByTestId('viva-next').click(); }
  await expect(p.getByTestId('viva-done')).toContainText('Viva done');
  await expect(p.getByTestId('viva-done')).toContainText('when results are published'); // no mark before publishing
  const v = await call(S1, 'GET', `/v1/student/assessments/${assessmentId}/viva`);
  expect(v.session.status).toBe('done');
  expect(v.session.score).toBeNull();
});

test('faculty see the viva, the integrity checks, and can change the viva mark', async () => {
  await fac.goto(`/faculty/assessments/${assessmentId}/results`);
  const r = await call('r.menon', 'GET', `/v1/assessments/${assessmentId}/results`);
  if (!r.rows.length) { await fac.getByRole('button', { name: /evaluation|Evaluate/ }).first().click(); }
  await expect(fac.getByTestId('rank-row')).toHaveCount(1, { timeout: 400_000 });
  const row = await until(async () => (await call<{ items: any[] }>('r.menon', 'GET', `/v1/assessments/${assessmentId}/vivas`)).items.find((x) => x.scoring === 'done' || x.scoring === 'failed'));
  await fac.getByTestId('rank-row').first().getByRole('button', { name: 'Why?' }).click();
  const panel = fac.getByTestId('viva-panel');
  await expect(panel).toContainText(`Vani Viva ${RUN}`, { timeout: 45_000 }); // the viva list can take a few seconds
  await panel.getByText(/Transcript \(4 answers\)/).click();
  await expect(panel).toContainText('twenty seven');
  if (row.scoring === 'done') {
    await expect(panel).toContainText('/ 10');
    if (row.authorship != null) await expect(fac.getByTestId('authorship-light')).toContainText('Authorship');
  } else await expect(panel).toContainText('Needs your mark');
  await panel.getByRole('button', { name: 'Change viva mark' }).click();
  await panel.getByLabel('Mark (out of 10)').fill('7.5');
  await panel.getByLabel(/Why\?/).fill('Clear, specific answers about the threshold and testing.');
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(fac.getByRole('status').filter({ hasText: 'Viva mark changed' })).toBeVisible();
  // Integrity: the real DOI resolves, the invented one doesn't (needs internet from the API).
  const integ = fac.getByTestId('integrity-panel');
  await expect(integ).toContainText(/of 2 references found|Running after marking/, { timeout: 120_000 });
  const ev = await until(async () => { const d = await call('r.menon', 'GET', `/v1/evaluations/${row ? (await call('r.menon', 'GET', `/v1/assessments/${assessmentId}/results`)).rows[0].evaluationId : ''}`); return d.integrity ? d : null; }, 180_000);
  expect(ev.integrity.citations.total).toBe(2);
  expect(ev.integrity.citations.items.find((i: { doi?: string }) => i.doi === '10.1038/nature14539')?.status).toBe('verified');
  expect(ev.integrity.citations.items.find((i: { doi?: string }) => i.doi?.startsWith('10.99999'))?.status).toBe('not_found');
  await fac.keyboard.press('Escape');
});

test('calibration: the AI’s mark stays hidden until the faculty marks that viva', async () => {
  await fac.goto(`/faculty/assessments/${assessmentId}/calibration`);
  const row = fac.getByTestId('calib-row').first();
  await expect(row).toContainText('Not marked yet');
  await row.getByRole('button', { name: `Vani Viva ${RUN}` }).click();
  await row.getByLabel('Your mark (out of 10)').fill('7');
  await row.getByRole('button', { name: 'Save my mark' }).click();
  await expect(row).toContainText('You 7 · AI 7.5');
  await expect(fac.getByTestId('calib-stats')).toContainText('Mark at least 3 vivas');
});

test('reports: NBA, NAAC and LMS exports carry the viva and overall marks', async () => {
  await fac.goto(`/faculty/assessments/${assessmentId}/results`);
  const pick = async (v: string) => { const [dl] = await Promise.all([fac.waitForEvent('download'), fac.getByTestId('report-menu').selectOption(v)]); return readFileSync(await dl.path()); };
  const nba = XLSX.read(await pick('nba'));
  expect(nba.SheetNames).toEqual(expect.arrayContaining(['CO attainment', 'PO attainment', 'Students']));
  const st = XLSX.utils.sheet_to_json<Record<string, unknown>>(nba.Sheets['Students']!);
  expect(st[0]).toMatchObject({ Name: `Vani Viva ${RUN}`, 'Viva /10': 7.5 });
  const naac = XLSX.read(await pick('naac'));
  expect(XLSX.utils.sheet_to_json<Record<string, unknown>>(naac.Sheets['2.6.3 Pass percentage']!)[0]).toMatchObject({ 'Students appeared': 1 });
  const csv = (await pick('lms')).toString('utf8').replace(/^﻿/, '').split('\r\n');
  expect(csv[0]).toBe(`Email address,ID number,Full name,Viva E2E ${RUN},Viva E2E ${RUN} feedback`);
  expect(csv[1]).toContain(`${S1}@demo.projx.in`);
});

test('after publishing, the student sees the viva mark and the overall mark', async ({ browser }) => {
  await call('r.menon', 'POST', `/v1/assessments/${assessmentId}/results/publish`);
  const p = await loggedIn(browser, S1, `/student/grades/${assessmentId}`);
  const v = p.getByTestId('viva-result');
  await expect(v).toContainText('7.5 / 10');
  await expect(v).toContainText('Overall');
  const g = await call(S1, 'GET', `/v1/student/grades/${assessmentId}`).catch(() => null);
  if (g?.result?.viva) expect(g.result.viva.overallPct).toBe(Math.round((g.result.viva.projectPct * 0.8 + 75 * 0.2) * 10) / 10);
});
