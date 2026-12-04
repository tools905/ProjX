import { expect, test } from '@playwright/test';
import { accessToken, D, loggedIn, pageAs } from './helpers';

test('unknown email gets a clear error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('University email').fill('nobody' + D);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.locator('.banner[role=alert]')).toContainText("isn't registered with ProjX");
});

test('signed-out users are sent to login', async ({ page }) => {
  await page.goto('/admin/rosters');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Frosters/);
});

for (const [who, home, nav] of [
  ['vikram.nair', '/admin', 'Dashboard'],
  ['divya.menon', '/faculty', 'Dashboard'],
  ['rohan.mehta', '/student', 'Home'],
] as const) {
  test(`${who} signs in and lands on ${home}`, async ({ browser }) => {
    const page = await pageAs(browser, who);
    await expect(page).toHaveURL(new RegExp(`${home}$`));
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: nav })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('role-label')).toBeVisible(); // single role: no switcher
  });
}

test('the dev mailbox (/outlook) lists the app’s emails', async ({ browser }) => {
  // Sign-in codes now go out by real email (Supabase SMTP); app emails are still logged here.
  const page = await pageAs(browser, 'rohan.mehta');
  await page.goto('/outlook');
  await expect(page.getByTestId('mail-row').first()).toBeVisible();
});

test('Prof. R. Menon switches between faculty and programme admin', async ({ browser }) => {
  const page = await loggedIn(browser, 'r.menon');
  const sel = page.getByLabel('Switch role');
  await sel.selectOption('programme_admin');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('link', { name: 'Students' })).toBeVisible();
  await sel.selectOption('faculty');
  await expect(page).toHaveURL(/\/faculty$/);
  await expect(page.getByRole('link', { name: 'Assessments', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Switch role')).toHaveValue('faculty'); // persisted server-side
});

test('a student opening an admin URL sees the no-access page', async ({ browser }) => {
  const page = await loggedIn(browser, 'diya.malhotra');
  await page.goto('/admin/rosters');
  await expect(page.getByTestId('forbidden')).toContainText("You can't open this page");
});

test('API refuses a role the user does not hold (403 FORBIDDEN)', async ({ browser }) => {
  const page = await loggedIn(browser, 'diya.malhotra');
  const token = await accessToken(page);
  const r = await page.request.post('http://localhost:4000/v1/me/active-role', { headers: { Authorization: `Bearer ${token}` }, data: { role: 'programme_admin' } });
  const status = [r.status(), (await r.json()).code];
  expect(status).toEqual([403, 'FORBIDDEN']);
});

test('the app is dark only, and phone width shows the bottom nav', async ({ browser }) => {
  const page = await loggedIn(browser, 'divya.menon');
  await expect(page.locator('html')).toHaveAttribute('data-px', 'dark');
  await expect(page.getByRole('button', { name: /Switch to (dark|light) mode/ })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 800 });
  const side = page.locator('aside.side');
  await expect(side).toHaveCSS('height', '64px');
});

test('sign out returns to login', async ({ browser }) => {
  const page = await loggedIn(browser, 's.iyer');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
});
