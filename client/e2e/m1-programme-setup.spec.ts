import { expect, test, type Page } from '@playwright/test';
import { API, accessToken, loggedIn, myCourseCodes, signIn } from './helpers';

test.describe.configure({ mode: 'serial' });

let admin: Page;
test.beforeAll(async ({ browser }) => { admin = await loggedIn(browser, 'vikram.nair', '/admin'); });

test('faculty sees only their course and saves outcomes by keyboard, with no approval step', async ({ browser }) => {
  const page = await loggedIn(browser, 'divya.menon', '/faculty');
  const rows = page.getByTestId('course-row');
  const mine = await myCourseCodes('divya.menon');
  expect(mine).toContain('CS3202');
  expect(mine).not.toContain('CS4101'); // Prof. R. Menon's course
  await expect(rows).toHaveCount(mine.length);
  await expect(rows.filter({ hasText: 'CS4101' })).toHaveCount(0);
  const dbms = rows.filter({ hasText: 'CS3202 DBMS' });
  await expect(dbms).toHaveCount(1);
  await dbms.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page).toHaveURL(/\/faculty\?course=/);
  await page.getByTestId('course-card').getByRole('link', { name: /outcomes/i }).click();
  await expect(page).toHaveURL(/\/faculty\/settings\?tab=outcomes/);
  await expect(page.getByRole('grid', { name: 'CO to PO matrix' })).toBeVisible();
  // CO1's PO weightages: 60% / 40%, or 70% / 30%, so the form is dirty on every run. A row must add up to 100%.
  const po1 = page.getByLabel('CO1 to PO1 weightage'), po2 = page.getByLabel('CO1 to PO2 weightage');
  const now = (await po1.inputValue()) === '60' ? ['70', '30'] : ['60', '40'];
  for (const cell of await page.getByLabel(/^CO1 to .+ weightage$/).all()) await cell.fill('');
  await po1.fill(now[0]!);
  await expect(page.getByText(/must add up to 100%/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save outcomes' })).toBeDisabled();
  await po2.fill(now[1]!);
  await expect(page.getByTestId('co-total-CO1')).toHaveText('100%');
  await page.getByRole('button', { name: 'Save outcomes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Course outcomes saved' })).toBeVisible(); // save finished
  await expect(page.getByText(/waiting for approval/)).toHaveCount(0);
});

test('faculty outcome changes need no admin approval', async () => {
  await admin.goto('/admin');
  await expect(admin.getByTestId('attention-item').filter({ hasText: 'CS3202' }).filter({ hasText: 'waiting for approval' })).toHaveCount(0);
});

test('admin adds a course, assigns faculty from the dashboard, then deletes it', async () => {
  await admin.goto('/admin/settings?tab=term');
  await admin.getByRole('button', { name: '+ Add course' }).click();
  const dlg = admin.getByRole('dialog', { name: 'Add a course' });
  await dlg.getByLabel('Code').fill('CS4999');
  await dlg.getByLabel('Name', { exact: true }).fill('Test course');
  await dlg.getByRole('button', { name: 'CSE Sec A' }).click();
  await dlg.getByRole('button', { name: 'Add course' }).click();
  await expect(admin.getByTestId('course-row').filter({ hasText: 'CS4999' })).toBeVisible();

  await admin.goto('/admin');
  const item = admin.getByTestId('attention-item').filter({ hasText: 'CS4999' });
  await expect(item).toContainText('no faculty assigned');
  await item.getByLabel(/Faculty for CS4999/).selectOption({ label: 'Prof. K. Rao' });
  await item.getByRole('button', { name: 'Assign' }).click();
  await expect(admin.getByTestId('attention-item').filter({ hasText: 'CS4999' })).toHaveCount(0);

  // CS4999 has CSE Sec A students attached? No: new sections start empty, so it can be deleted.
  await admin.goto('/admin/settings?tab=term');
  await admin.getByTestId('course-row').filter({ hasText: 'CS4999' }).getByRole('button', { name: 'Delete' }).click();
  await admin.getByRole('button', { name: 'Delete course' }).click();
  await expect(admin.getByTestId('course-row').filter({ hasText: 'CS4999' })).toHaveCount(0);
});

test('outcomes: add a PSO, persists after reload, then remove it', async () => {
  await admin.goto('/admin/settings?tab=outcomes');
  await expect(admin.getByTestId('outcome-row').first()).toBeVisible();
  if (await admin.getByLabel('Title for PSO3').count()) { // leftover from an interrupted run
    await admin.getByRole('button', { name: 'Remove PSO3' }).click();
    await admin.getByRole('button', { name: 'Save outcomes' }).click();
    await expect(admin.getByRole('button', { name: 'Save outcomes' })).toBeDisabled(); // saved and reloaded
  }
  await admin.getByRole('button', { name: '+ PSO' }).click();
  await admin.getByLabel('Title for PSO3').fill('Communicate technical work');
  await admin.getByRole('button', { name: 'Save outcomes' }).click();
  await expect(admin.getByRole('button', { name: 'Save outcomes' })).toBeDisabled(); // saved and reloaded
  await admin.reload();
  await expect(admin.getByLabel('Title for PSO3')).toHaveValue('Communicate technical work');
  await admin.getByRole('button', { name: 'Remove PSO3' }).click();
  await admin.getByRole('button', { name: 'Save outcomes' }).click();
  await expect(admin.getByRole('button', { name: 'Save outcomes' })).toBeDisabled(); // saved and reloaded
  await admin.reload();
  await expect(admin.getByLabel('Title for PSO3')).toHaveCount(0);
});

test('policies: amber must be below red; saving creates a new version', async () => {
  await admin.goto('/admin/settings?tab=policies');
  const version = Number((await admin.getByText(/^Version \d+/).textContent())!.match(/Version (\d+)/)![1]);
  await admin.getByLabel('Similarity amber above').fill('35');
  await admin.getByRole('button', { name: 'Save policies' }).click();
  await expect(admin.locator('.banner[role=alert]')).toContainText('Similarity amber must be below red');
  await admin.getByLabel('Similarity amber above').fill('20');
  await admin.getByLabel('Appeal window').fill('10');
  await admin.getByRole('button', { name: 'Save policies' }).click();
  await expect(admin.getByText(`Version ${version + 1}`)).toBeVisible();
  await admin.getByLabel('Appeal window').fill('7');
  await admin.getByRole('button', { name: 'Save policies' }).click();
  await expect(admin.getByText(`Version ${version + 2}`)).toBeVisible();
});

test('rubric template: marks must total 10; create, publish, delete', async () => {
  await admin.goto('/admin/settings?tab=templates');
  await admin.getByRole('button', { name: '+ New template' }).click();
  const dlg = admin.getByRole('dialog', { name: 'New rubric template' });
  await dlg.getByLabel('Name', { exact: true }).fill('E2E sprint review');
  await dlg.getByLabel('Criterion 1 name').fill('Demo');
  await dlg.getByLabel('Criterion 1 marks').fill('4');
  await expect(dlg.getByRole('button', { name: 'Save template' })).toBeDisabled();
  await dlg.getByLabel('Criterion 1 marks').fill('5');
  await dlg.getByRole('button', { name: 'Save template' }).click();
  const card = admin.getByTestId('template-card').filter({ hasText: 'E2E sprint review' });
  await expect(card).toContainText('Draft');
  await card.getByRole('button', { name: 'Publish' }).click();
  await expect(card).toContainText('Published');
  await card.getByRole('button', { name: 'Delete' }).click();
  await admin.getByRole('dialog', { name: 'Are you sure?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(card).toHaveCount(0);
});

test('import: 3 bad rows found, fixed or skipped, imported with invites, then undone', async () => {
  await admin.goto('/admin/students');
  await admin.getByRole('button', { name: 'Import' }).click();
  const w = admin.getByRole('dialog', { name: 'Import students' });
  await w.getByLabel('Add them to section').selectOption({ label: 'B.Tech CSE 2022–26 · Section B' });
  await w.locator('#imp-file').setInputFiles('e2e/fixtures/roster-3-bad.csv');
  await w.getByRole('button', { name: 'Upload' }).click();
  await expect(w.locator('#map-rollNo')).toHaveValue('Roll No'); // auto-matched
  await w.getByRole('button', { name: 'Check rows' }).click();
  const bad = w.getByTestId('bad-row');
  await expect(bad).toHaveCount(3);
  await expect(bad.nth(0)).toContainText('Email is not a university address');
  await expect(bad.nth(1)).toContainText('Roll number already used by Vikram Singh');
  await expect(bad.nth(2)).toContainText('Roll number is missing');
  await bad.nth(0).getByLabel('Email is not a university address').fill('aarav.shah@demo.projx.in');
  await bad.nth(0).getByRole('button', { name: 'Save fix' }).click();
  await expect(bad).toHaveCount(2);
  await bad.nth(0).getByLabel(/Roll number already used/).fill('CS21B304');
  await bad.nth(0).getByRole('button', { name: 'Save fix' }).click();
  await expect(bad).toHaveCount(1);
  await bad.nth(0).getByRole('button', { name: 'Skip row' }).click();
  await w.getByRole('button', { name: 'Continue' }).click();
  await expect(w.getByLabel('Create accounts and send invite emails')).toBeChecked();
  await w.getByRole('button', { name: 'Import 4 students' }).click();
  await expect(admin.getByRole('status').filter({ hasText: '4 students imported' })).toBeVisible();

  const mail = await (await admin.request.get(`${API}/v1/dev/outbox?to=tara.iyer`)).json();
  expect(mail.items.some((m: { subject: string }) => m.subject.includes("You're on ProjX"))).toBe(true);
  await admin.getByLabel('Search students').fill('Tara Iyer');
  await expect(admin.getByRole('cell', { name: 'Tara Iyer' })).toBeVisible();

  await admin.getByLabel('Search students').fill('');
  await admin.getByTestId('import-row').first().getByRole('button', { name: 'Undo' }).click();
  await admin.getByRole('button', { name: 'Undo import' }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'Import undone: 4 removed' })).toBeVisible();
  await admin.getByLabel('Search students').fill('Tara Iyer');
  await expect(admin.getByRole('cell', { name: 'Tara Iyer' })).toHaveCount(0);
});

test('students: add, edit and remove one student', async () => {
  await admin.goto('/admin/students');
  const secA = admin.getByTestId('batch').filter({ hasText: 'CSE Sec A' }).first();
  await secA.getByRole('button', { name: '+ Add student' }).click();
  const dlg = admin.getByRole('dialog');
  await dlg.getByLabel('Name', { exact: true }).fill('Zoya Khan');
  await dlg.getByLabel('University email').fill('zoya.khan@demo.projx.in');
  await dlg.getByLabel('Roll number').fill('CS21B399');
  await dlg.getByRole('button', { name: 'Add student' }).click();
  await admin.getByLabel('Search students').fill('Zoya');
  const row = admin.getByRole('row').filter({ hasText: 'Zoya Khan' }).first();
  await expect(row).toContainText('CS21B399');
  await row.getByRole('button', { name: 'Edit' }).click();
  await admin.getByRole('dialog').getByLabel('Roll number').fill('CS21B398');
  await admin.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('row').filter({ hasText: 'Zoya Khan' }).first()).toContainText('CS21B398');
  await admin.getByRole('row').filter({ hasText: 'Zoya Khan' }).first().getByRole('button', { name: 'Remove' }).click();
  await admin.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await expect(admin.getByRole('cell', { name: 'Zoya Khan' })).toHaveCount(0);
});

test('people: invite faculty, they sign in from the email, then admin removes them', async ({ browser }) => {
  await admin.goto('/admin/settings?tab=people');
  // Clean up a previous run.
  const old = admin.getByTestId('person-row').filter({ hasText: 'Meena Pillai' });
  if (await old.count()) { await old.getByRole('button', { name: 'Remove' }).click(); await admin.getByRole('button', { name: 'Remove', exact: true }).last().click(); }
  await admin.getByRole('button', { name: 'Invite faculty' }).click();
  const dlg = admin.getByRole('dialog', { name: 'Invite faculty' });
  await dlg.getByLabel('Name', { exact: true }).fill('Prof. Meena Pillai');
  await dlg.getByLabel('University email').fill('meena.pillai@demo.projx.in');
  await dlg.getByRole('button', { name: 'Send invite' }).click();
  await expect(admin.getByTestId('invite-row').filter({ hasText: 'Meena Pillai' })).toBeVisible();
  const mail = await (await admin.request.get(`${API}/v1/dev/outbox?to=meena.pillai`)).json();
  expect(mail.items.map((m: { subject: string }) => m.subject)).toContain("You're invited to ProjX as faculty");

  const ctx = await browser.newContext(); const meena = await ctx.newPage();
  await signIn(meena, 'meena.pillai');
  await expect(meena).toHaveURL(/\/faculty$/);
  await expect(meena.getByTestId('no-courses')).toBeVisible();
  await ctx.close();

  await admin.reload();
  const row = admin.getByTestId('person-row').filter({ hasText: 'Meena Pillai' });
  await expect(row).toBeVisible();
  await expect(admin.getByTestId('invite-row').filter({ hasText: 'Meena Pillai' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Remove' }).click();
  await admin.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await expect(row).toHaveCount(0);
});

test('students cannot open admin pages or call admin APIs', async ({ browser }) => {
  const page = await loggedIn(browser, 'diya.malhotra', '/admin/settings');
  await expect(page.getByTestId('forbidden')).toBeVisible();
  const r = await page.request.get(`${API}/v1/programme/students`, { headers: { Authorization: `Bearer ${await accessToken(page)}` } });
  expect(r.status()).toBe(403);
});
