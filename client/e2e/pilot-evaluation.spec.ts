import { expect, test, type Page } from '@playwright/test';
import * as XLSX from 'xlsx';
import { readFileSync, writeFileSync } from 'node:fs';
import { loggedIn, sessionFor, useRole } from './helpers';

/**
 * Pilot journey (capstone-pilot-plan.md): faculty add a batch, create an assessment from our Word template,
 * answer "How you'll judge it", publish; students submit; the AI evaluates each project; faculty see the ranking
 * with reasons, publish; a student raises a grievance; faculty uphold it and the project is re-evaluated.
 * Runs with or without GEMINI_API_KEY (offline stand-in marking without it).
 */
const API = 'http://localhost:4000';
const RUN = Date.now().toString(36);
const BATCH = `Pilot E2E ${RUN}`;
const S1 = `pe1.${RUN}`, S2 = `pe2.${RUN}`;
test.describe.configure({ mode: 'serial' });
test.setTimeout(900_000); // real Gemini marking takes minutes on a free key

async function call<T = any>(local: string, method: string, path: string, body?: unknown): Promise<T> {
  const s = await sessionFor(local);
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j)}`);
  return j as T;
}

let fac: Page;
let assessmentId = '';
test.beforeAll(async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  fac = await loggedIn(browser, 'r.menon', '/faculty');
});

test('faculty add a batch from the student template; students get a welcome email', async () => {
  const file = `test-results/students-${RUN}.xlsx`;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Name', 'Email', 'University ID', 'Admission number', 'Gender'],
    [`Asha Pilot ${RUN}`, `${S1}@demo.projx.in`, `PE${RUN}1`, 'ADM1', 'Female'], [`Ravi Pilot ${RUN}`, `${S2}@demo.projx.in`, `PE${RUN}2`, 'ADM2', 'Male'], ['No Id', `x${RUN}@gmail.com`, '', '', '']]), 'Students');
  writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  await fac.getByRole('button', { name: '+ Add a batch' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Add a batch of students' });
  await dlg.getByLabel('Course').selectOption({ label: 'CS4101 Capstone' });
  await dlg.getByLabel('Batch name').fill(BATCH);
  await dlg.locator('#b-file').setInputFiles(file);
  await dlg.getByRole('button', { name: 'Check file' }).click();
  await expect(dlg.getByTestId('batch-check')).toContainText('2 of 3 students ready');
  await expect(dlg.getByTestId('batch-check')).toContainText('Row 4');
  await dlg.getByRole('button', { name: 'Add 2 students' }).click();
  await expect(fac.getByRole('status').filter({ hasText: '2 students added and emailed' })).toBeVisible();
  const mail = await (await fetch(`${API}/v1/dev/outbox?to=${S1}`)).json();
  expect(mail.items.some((m: { subject: string }) => m.subject === 'Welcome to ProjX: CS4101 Capstone')).toBe(true);
});

test('create from our Word template: one click fills basics, rubric and how each criterion is judged', async () => {
  await fac.goto('/faculty/assessments');
  await fac.getByRole('button', { name: '+ Create assessment' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Create an assessment' });
  await dlg.getByLabel('Course').selectOption({ label: 'CS4101 Capstone' });
  await dlg.locator('#cr-doc').setInputFiles('e2e/fixtures/assessment-filled.docx');
  await dlg.getByRole('button', { name: 'Create from document' }).click();
  await expect(fac).toHaveURL(/\/faculty\/assessments\/[0-9a-f-]{36}$/);
  assessmentId = fac.url().split('/').pop()!;
  await expect(fac.getByLabel('Title')).toHaveValue('GenAI Customer Support Assistant');
  await expect(fac.getByLabel('Brief for students')).toHaveValue(/retrieval-augmented assistant/);
  await expect(fac.getByLabel('Late policy').locator('option:checked')).toHaveText('2 days, 10% a day'); // the document's policy, not the default
  await expect(fac.getByText('Pick who gets this assessment.')).toBeVisible(); // nothing ticked, so nobody is emailed by mistake
  // Pilot set-up for the test: individual work, open now, due in 2 days, only the new batch; a written report.
  const a = await call('r.menon', 'GET', `/v1/assessments/${assessmentId}`);
  const batch = a.sections.find((s: { name: string }) => s.name === BATCH);
  await call('r.menon', 'PATCH', `/v1/assessments/${assessmentId}`, { title: `RAG assistant ${RUN}`, mode: 'individual', opensAt: new Date(Date.now() - 36e5).toISOString(), dueAt: new Date(Date.now() + 48 * 36e5).toISOString(), sectionIds: [batch.id] });
  const cos = a.cos.filter((c: { status: string }) => c.status === 'approved');
  await call('r.menon', 'PUT', `/v1/assessments/${assessmentId}/rubric`, { criteria: a.criteria.map((c: { name: string; description: string; marks: number }, i: number) => ({ name: c.name, description: c.description, marks: c.marks, courseOutcomeId: cos[i % cos.length].id, levels: null })) });
  await call('r.menon', 'PUT', `/v1/assessments/${assessmentId}/deliverables`, { items: [{ kind: 'text', label: 'Report', help: '', required: true, config: { long: true, maxWords: null } }] });

  await fac.reload();
  await fac.getByRole('button', { name: '3. How you’ll judge it' }).click();
  await expect(fac.getByLabel('In your words, what is this project about? *')).toHaveValue(/RAG support assistant/);
  await expect(fac.getByTestId('judge-criterion')).toHaveCount(4);
  await expect(fac.getByLabel('Retrieval design: What does an excellent answer look like?')).toHaveValue(/at least two options/);
  await fac.getByLabel('Retrieval design: Common mistakes to look for').fill('Claiming retrieval works without measuring it.');
  await expect(fac.getByTestId('judge-state')).toHaveText('Saved');
  await fac.getByRole('button', { name: 'Next: Publish' }).click();
  await expect(fac.getByTestId('checklist')).toContainText('Ready to publish');
  await fac.getByRole('button', { name: 'Publish assessment' }).click();
  await fac.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await expect(fac.getByRole('status').filter({ hasText: /Published\. 2 students notified/ })).toBeVisible();
});

test('two students submit (one nearly copies the other)', async ({ browser }) => {
  const good = 'Our retrieval design compares chunk size 256 and 512 with two embedding models; top-k of 5 won after experiments. Every answer cites a source document and unanswerable questions are refused. Our evaluation used a test set of 120 questions with faithfulness 0.91 and an error analysis.';
  for (const [who, text] of [[S1, good], [S2, `${good} We also added a feedback button.`]] as const) {
    const p = await loggedIn(browser, who, '/student');
    await expect(p.getByRole('link', { name: 'Grades' })).toBeVisible();
    await p.getByTestId('assessment-card').filter({ hasText: `RAG assistant ${RUN}` }).click();
    await p.getByTestId('primary-action').click();
    await p.getByLabel('Report').fill(text);
    await p.getByLabel('Report').blur();
    await p.getByRole('checkbox', { name: /own work/ }).check();
    await p.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(p.getByTestId('receipt-code')).toBeVisible();
  }
});

test('AI evaluation ranks the batch with reasons; copying is penalised; faculty publish', async () => {
  await fac.goto(`/faculty/assessments/${assessmentId}/results`);
  await fac.getByRole('button', { name: 'Run AI evaluation' }).click();
  await expect(fac.getByTestId('rank-row')).toHaveCount(2, { timeout: 700_000 });
  await expect(fac.getByTestId('rank-row').first()).toContainText(/%/, { timeout: 120_000 }); // similarity done
  await expect(fac.getByTestId('rank-row').first()).toContainText('(−20%)');
  await fac.getByTestId('rank-row').first().getByRole('button', { name: 'Why?' }).click();
  const ev = fac.getByTestId('evaluation');
  await expect(ev.getByTestId('score')).toHaveCount(4);
  await expect(ev).toContainText(/No parts claimed|claimed/); // who did what (student & claimed parts)
  await expect(ev).toContainText('Matching text in other projects');
  await fac.keyboard.press('Escape');
  await fac.getByRole('button', { name: 'Publish results' }).click();
  await fac.getByRole('dialog', { name: 'Are you sure?' }).getByRole('button', { name: 'Publish results' }).click();
  await expect(fac.getByRole('status').filter({ hasText: 'Results published for 2 projects' })).toBeVisible();
});

test('a student raises a grievance; faculty uphold it; the clarification re-evaluates the project', async ({ browser }) => {
  const s = await loggedIn(browser, S1, `/student/grades/${assessmentId}`);
  await expect(s.getByTestId('final')).toBeVisible();
  await expect(s.getByTestId('criterion')).toHaveCount(4);
  await s.getByTestId('criterion').filter({ hasText: 'Grounded answers' }).getByRole('button', { name: 'This reason looks wrong' }).click();
  await s.getByLabel('What looks wrong?').fill('Our citations are listed in the appendix of the report.');
  await s.getByRole('button', { name: 'Send' }).click();
  await expect(s.getByText('Grievance sent · waiting for faculty')).toBeVisible();

  await fac.reload();
  const g = fac.getByTestId('grievance');
  await expect(g).toContainText('appendix');
  await g.getByRole('button', { name: 'Decide' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Decide this grievance' });
  await dlg.getByLabel('Your answer to the student').fill('Agreed: citations in an appendix count.');
  await dlg.getByLabel('Clarification for the AI').fill('Citations listed in an appendix count as citing sources.');
  await dlg.getByRole('button', { name: 'Send decision' }).click();
  await expect(fac.getByRole('status').filter({ hasText: 'Upheld' })).toBeVisible();
  await expect(fac.getByTestId('rank-row')).toHaveCount(2); // the re-evaluated project stays in the ranking
  await expect(fac.getByText(/source of truth v2/)).toBeVisible({ timeout: 700_000 });
});

test('faculty download the batch ranking as Excel', async () => {
  await fac.goto(`/faculty/assessments/${assessmentId}/results`);
  await expect(fac.getByTestId('rank-row')).toHaveCount(2);
  const [dl] = await Promise.all([fac.waitForEvent('download'), fac.getByRole('button', { name: 'Download Excel' }).click()]);
  const wb = XLSX.read(readFileSync(await dl.path()));
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Ranking']!);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ Rank: 1 });
  expect(Object.keys(rows[0]!)).toEqual(expect.arrayContaining(['Team / student', 'Members', 'Retrieval design (/3)', 'Final (/10)', 'Copying %']));
});

test('programme manager oversees faculty, batches, rankings, grievances and the learning loop, and downloads them', async ({ browser }) => {
  const admin = await loggedIn(browser, 'vikram.nair', '/admin/overview');
  await expect(admin.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(admin.getByTestId('faculty-table')).toContainText('Prof. R. Menon');
  await admin.getByRole('tab', { name: 'Batches' }).click();
  await expect(admin.getByTestId('batches-table')).toContainText(BATCH);
  await admin.getByRole('tab', { name: 'Rankings' }).click();
  const opt = await admin.getByLabel('Assessment').locator('option', { hasText: `RAG assistant ${RUN}` }).getAttribute('value');
  await admin.getByLabel('Assessment').selectOption(opt!);
  await expect(admin.getByTestId('admin-rank-row')).toHaveCount(2);
  await admin.getByRole('tab', { name: 'Grievances' }).click();
  await expect(admin.getByTestId('grievances-table')).toContainText('appendix');
  await admin.getByRole('tab', { name: 'Learning loop' }).click();
  await expect(admin.getByTestId('learning-table')).toContainText('Citations listed in an appendix count as citing sources.');
  const [dl] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Download everything (Excel)' }).click()]);
  const wb = XLSX.read(readFileSync(await dl.path()));
  expect(wb.SheetNames).toEqual(expect.arrayContaining(['Faculty', 'Batches', 'Grievances', 'Learning loop']));
  expect(wb.SheetNames.some((n) => n.startsWith(`RAG assistant ${RUN}`))).toBe(true);
});
