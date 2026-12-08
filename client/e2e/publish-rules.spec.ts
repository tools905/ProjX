import { expect, test, type Page } from '@playwright/test';
import { accessToken, loggedIn, useRole } from './helpers';

/**
 * Publishing rules (7 Dec 2026): an assessment cannot be published without a future due date and at least one
 * section or batch. The Publish button stays disabled, the checklist says why, and the API refuses too.
 */
const API = 'http://localhost:4000';
const TITLE = `E2E Publish rules ${Date.now().toString(36)}`;
test.describe.configure({ mode: 'serial' });

let fac: Page;
let id = '';
test.beforeAll(async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  fac = await loggedIn(browser, 'r.menon', '/faculty/assessments');
});

test('a new draft cannot be published: no due date, no section', async () => {
  await fac.getByRole('button', { name: '+ Create assessment' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Create an assessment' });
  await dlg.getByLabel('Course').selectOption({ label: 'CS4101 Capstone' });
  await dlg.getByLabel('Title').fill(TITLE);
  await dlg.getByRole('button', { name: 'Create draft' }).click();
  await expect(fac).toHaveURL(/\/faculty\/assessments\/[0-9a-f-]{36}$/);
  id = new URL(fac.url()).pathname.split('/').pop()!;

  const blockers = fac.getByTestId('publish-blockers');
  await expect(blockers).toContainText('Choose who gets this');
  await expect(blockers).toContainText('Set a due date');
  await expect(fac.getByRole('button', { name: 'Publish assessment' })).toBeDisabled();
  await expect(fac.getByTestId('publish-summary')).toContainText('Not set yet');
});

test('the API refuses to publish it too', async () => {
  const r = await fac.request.post(`${API}/v1/assessments/${id}/publish`, { headers: await authHeaders(fac) });
  expect(r.status()).toBe(400);
  const body = await r.json();
  expect(JSON.stringify(body.details?.issues ?? [])).toMatch(/due date/);
});

test('a due date alone is not enough; a section as well enables Publish', async () => {
  await fac.getByLabel('Due').fill('2027-02-10T17:00');
  await expect(fac.getByTestId('save-state')).toHaveText('Draft saved');
  const blockers = fac.getByTestId('publish-blockers');
  await expect(blockers).not.toContainText('Set a due date');
  await expect(blockers).toContainText('Choose who gets this');
  await expect(fac.getByRole('button', { name: 'Publish assessment' })).toBeDisabled();

  await fac.getByRole('button', { name: /^CSE Sec A/ }).click();
  await expect(fac.getByTestId('save-state')).toHaveText('Draft saved');
  await expect(fac.getByTestId('publish-blockers')).toHaveCount(0);
  await expect(fac.getByRole('button', { name: 'Publish assessment' })).toBeEnabled();
});

test('a due date in the past blocks publishing again', async () => {
  await fac.getByLabel('Due').fill('2020-01-10T17:00');
  await expect(fac.getByTestId('publish-blockers')).toContainText('The due date has passed');
  await expect(fac.getByRole('button', { name: 'Publish assessment' })).toBeDisabled();
});

async function authHeaders(page: Page) {
  return { Authorization: `Bearer ${await accessToken(page)}` };
}
