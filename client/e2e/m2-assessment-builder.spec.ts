import { expect, test, type Page } from '@playwright/test';
import { loggedIn, useRole } from './helpers';

const API = 'http://localhost:4000';
const TITLE = `E2E Capstone ${Date.now().toString(36)}`;
test.describe.configure({ mode: 'serial' });

let fac: Page;
let assessmentUrl = '';
test.beforeAll(async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  fac = await loggedIn(browser, 'r.menon', '/faculty/assessments');
});

test('faculty creates a draft; leaving and coming back keeps it', async () => {
  await fac.getByRole('button', { name: '+ Create assessment' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Create an assessment' });
  await dlg.getByLabel('Course').selectOption({ label: 'CS4101 Capstone' });
  await dlg.getByLabel('Title').fill(TITLE);
  await dlg.getByRole('button', { name: 'Create draft' }).click();
  await expect(fac).toHaveURL(/\/faculty\/assessments\/[0-9a-f-]{36}$/);
  assessmentUrl = new URL(fac.url()).pathname;
  if (process.env.DEBUG_NET) {
    fac.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes(':4000')) console.log('REQ', r.method(), (r.postData() ?? '').slice(0, 120)); });
    fac.on('requestfailed', (r) => console.log('FAILED', r.method(), r.url(), r.failure()?.errorText));
    fac.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
  }

  await expect(fac.getByText('Pick who gets this assessment.')).toBeVisible(); // nothing is ticked by default
  await fac.getByRole('button', { name: /^CSE Sec A/ }).click(); // only Sec A
  await fac.getByRole('button', { name: /^Team/ }).click();
  await fac.getByLabel('Opens').fill('2027-01-10T09:00');
  await fac.getByLabel('Due').fill('2027-02-10T17:00');
  await fac.getByLabel('Team lock date').fill('2027-02-01T17:00');
  await fac.getByLabel('Weight in final grade').fill('40');
  await fac.getByLabel('Brief for students').fill('Build a working prototype that solves a real campus problem.');
  await fac.locator('#excl').setInputFiles('e2e/fixtures/starter-template.txt');
  await expect(fac.getByTestId('exclusion')).toContainText('starter-template.txt');
  await expect(fac.getByTestId('save-state')).toHaveText('Draft saved');

  await fac.getByRole('button', { name: 'Save and close' }).click();
  await expect(fac).toHaveURL(/\/faculty\/assessments$/);
  await expect(fac.getByTestId('assessment-row').filter({ hasText: TITLE })).toContainText('Draft');
  await fac.goto(assessmentUrl);
  await expect(fac.getByLabel('Weight in final grade')).toHaveValue('40');
  await expect(fac.getByLabel('Brief for students')).toHaveValue(/real campus problem/);
  await expect(fac.getByRole('button', { name: /^CSE Sec B/ })).toHaveAttribute('aria-pressed', 'false');
});

test('rubric from a template; publish is blocked until marks total 10', async () => {
  await fac.getByRole('button', { name: 'Next: Rubric' }).click();
  await fac.getByLabel('Start from a rubric template').selectOption({ label: 'Capstone project (6 criteria)' });
  await expect(fac.getByTestId('criterion')).toHaveCount(6);
  await fac.getByLabel('Marks').first().fill('3'); // 2 → 3, total 11
  await expect(fac.getByTestId('rubric-total')).toContainText('11');
  await fac.getByRole('button', { name: 'Save rubric' }).click();
  await expect(fac.getByRole('status').filter({ hasText: 'Rubric saved' })).toBeVisible();

  await fac.getByRole('button', { name: 'Next: How you’ll judge it' }).click();
  await fac.getByLabel('In your words, what is this project about? *').fill('Students build a working prototype for a real campus problem and explain their design choices.');
  await expect(fac.getByTestId('judge-state')).toHaveText('Saved');
  await fac.getByRole('button', { name: 'Next: Publish' }).click();
  await expect(fac.getByTestId('checklist')).toContainText('Rubric marks add up to 11. They must total 10.');
  await fac.getByRole('button', { name: 'Publish assessment' }).click();
  await fac.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await expect(fac.getByTestId('checklist')).toContainText('must total 10');

  await fac.getByRole('button', { name: '2. Rubric' }).click();
  await fac.getByLabel('Marks').first().fill('2');
  await expect(fac.getByTestId('rubric-total')).toContainText('10');
  await fac.getByRole('button', { name: 'Save rubric' }).click();
  await expect(fac.getByRole('status').filter({ hasText: 'Rubric saved' })).toBeVisible();
});

test('publish summary and publish; Sec A students are emailed', async () => {
  await fac.getByRole('button', { name: '4. Publish' }).click();
  await expect(fac.getByTestId('publish-summary')).toContainText('63 students · CSE Sec A');
  await expect(fac.getByLabel('Viva length')).toHaveCount(0); // no viva in the pilot
  await expect(fac.getByTestId('checklist')).toContainText('Ready to publish');
  await fac.getByRole('button', { name: 'Publish assessment' }).click();
  await fac.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await expect(fac.getByRole('status').filter({ hasText: /Published\. \d+ students notified/ })).toBeVisible();
  await expect(fac.getByTestId('assessment-row').filter({ hasText: TITLE })).toContainText('Open');
  const mail = await (await fac.request.get(`${API}/v1/dev/outbox?to=diya.malhotra`)).json();
  expect(mail.items.some((m: { subject: string }) => m.subject === `New assessment: ${TITLE}`)).toBe(true);
});

test('Sec A student sees it with the rubric; a Sec B student does not', async ({ browser }) => {
  const diya = await loggedIn(browser, 'diya.malhotra', '/student');
  const card = diya.getByTestId('assessment-card').filter({ hasText: TITLE });
  await expect(card).toBeVisible();
  await card.click();
  await expect(diya.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(diya.getByTestId('rubric-row')).toHaveCount(6);
  await expect(diya.getByTestId('how-marked')).toContainText('AI marks your project against the standard your faculty set');
  await expect(diya.getByText(/viva/i)).toHaveCount(0);

  const vikram = await loggedIn(browser, 'vikram.singh', '/student');
  await expect(vikram.getByTestId('today-line')).toBeVisible();
  await expect(vikram.getByTestId('assessment-card').filter({ hasText: TITLE })).toHaveCount(0);
});

test('after publishing, a rubric change needs a reason and is recorded', async () => {
  await fac.goto(assessmentUrl);
  await fac.getByRole('button', { name: '2. Rubric' }).click();
  await expect(fac.getByText(/Students can already see this rubric/)).toBeVisible();
  await fac.getByLabel('Marks').nth(0).fill('1.5');
  await fac.getByLabel('Marks').nth(1).fill('2.5');
  await fac.getByRole('button', { name: 'Save rubric change' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Why are you changing the rubric?' });
  await dlg.getByLabel('Reason for the change').fill('Moved half a mark to design after the class discussion');
  await dlg.getByRole('button', { name: 'Save change' }).click();
  await expect(fac.getByText(/1 change so far/)).toBeVisible();
  await expect(fac.getByTestId('publish-summary')).toHaveCount(0); // still on step 2
});

test('clone makes a new draft, which can be deleted', async () => {
  await fac.goto('/faculty/assessments');
  // Clone and Delete live in the row's ⋯ menu.
  await fac.getByTestId('assessment-row').filter({ hasText: TITLE }).first().getByRole('button', { name: 'More actions' }).click();
  await fac.getByRole('menuitem', { name: 'Clone' }).click();
  await expect(fac).toHaveURL(/\/faculty\/assessments\/[0-9a-f-]{36}$/);
  await expect(fac.getByLabel('Title')).toHaveValue(`${TITLE} (copy)`);
  await fac.goto('/faculty/assessments');
  const copy = fac.getByTestId('assessment-row').filter({ hasText: `${TITLE} (copy)` });
  await expect(copy).toContainText('Draft');
  await copy.getByRole('button', { name: 'More actions' }).click();
  await copy.getByRole('menuitem', { name: 'Delete' }).click();
  await fac.getByRole('dialog', { name: 'Are you sure?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(copy).toHaveCount(0);
});
