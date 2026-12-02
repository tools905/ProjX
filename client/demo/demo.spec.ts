import { expect, test, type Page } from '@playwright/test';
import { loggedIn, useRole } from '../e2e/helpers';

/** Guided tour of ProjX M0–M2 for a screen recording. Run: npx playwright test -c demo/playwright.demo.config.ts */
const pause = (p: Page, ms = 1800) => p.waitForTimeout(ms);
const caption = async (p: Page, text: string) => {
  await p.evaluate((t) => {
    let el = document.getElementById('demo-cap');
    if (!el) { el = document.createElement('div'); el.id = 'demo-cap'; document.body.appendChild(el); }
    el.setAttribute('style', 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9999;background:#132a1d;color:#fff;padding:10px 18px;border-radius:10px;font:600 15px Schibsted Grotesk,system-ui;box-shadow:0 8px 24px #0004;max-width:80vw;text-align:center');
    el.textContent = t;
  }, text);
};
const DEMO = `Demo: Capstone final submission ${new Date().toISOString().slice(11, 16).replace(':', '')}`;

test('1 · Programme admin', async ({ browser }) => {
  const seed = await loggedIn(browser, 'vikram.nair', '/admin');
  const cookies = await seed.context().cookies(); await seed.context().close();
  const ctx = await browser.newContext({ recordVideo: { dir: 'demo/raw', size: { width: 1440, height: 900 } }, viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('/login'); await caption(p, 'Sign in with a university email; a 6-digit code arrives by email'); await pause(p, 1500);
  await p.getByLabel('University email').pressSequentially('vikram.nair@demo.projx.in', { delay: 40 }); await pause(p, 1500);
  await ctx.addCookies(cookies); await p.goto('/admin');
  await expect(p.getByRole('heading', { name: 'Needs your attention' })).toBeVisible({ timeout: 60_000 });
  await caption(p, 'Programme dashboard: what needs the admin, and progress by course'); await pause(p, 3500);
  const review = p.getByRole('button', { name: 'Review and approve' }).first();
  if (await review.count()) { await caption(p, 'Approve course outcomes in one click, without leaving the dashboard'); await review.click(); await pause(p, 3500); await p.keyboard.press('Escape'); }
  await p.getByRole('link', { name: 'Students' }).click(); await expect(p.getByTestId('batch').first()).toBeVisible({ timeout: 60_000 }); await caption(p, 'Students: rosters by section, search, add, edit, remove'); await pause(p, 2500);
  await p.getByLabel('Search students').fill('Meera'); await pause(p, 2000); await p.getByLabel('Search students').fill('');
  await caption(p, 'Import a CSV or Excel file: columns are matched and bad rows explained');
  await p.getByRole('button', { name: 'Import' }).click(); await pause(p, 1200);
  const w = p.getByRole('dialog', { name: 'Import students' });
  await w.locator('#imp-file').setInputFiles('e2e/fixtures/roster-3-bad.csv'); await pause(p, 1000);
  await w.getByRole('button', { name: 'Upload' }).click(); await expect(w.locator('#map-rollNo')).toBeVisible(); await pause(p, 2500);
  await w.getByRole('button', { name: 'Check rows' }).click();
  await expect(w.getByTestId('bad-row').first()).toBeVisible({ timeout: 60_000 }).catch(() => undefined); await pause(p, 4000);
  await w.getByRole('button', { name: 'Cancel' }).click();
  await p.getByRole('link', { name: 'Settings' }).click(); await expect(p.getByTestId('course-row').first()).toBeVisible({ timeout: 60_000 }); await caption(p, 'Settings: term and courses, people, policies, outcomes, rubric templates'); await pause(p, 2500);
  for (const t of ['People and roles', 'Policies', 'Outcomes', 'Rubric templates']) { await p.getByRole('link', { name: t }).click(); await pause(p, 2300); }
  await p.getByRole('link', { name: 'Policies' }).click(); await p.mouse.wheel(0, 700); await pause(p, 2500);
  await ctx.close();
});

test('2 · Faculty', async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  const seed = await loggedIn(browser, 'r.menon', '/faculty');
  const cookies = await seed.context().cookies(); await seed.context().close();
  const ctx = await browser.newContext({ recordVideo: { dir: 'demo/raw', size: { width: 1440, height: 900 } }, viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(cookies);
  const f = await ctx.newPage(); await f.goto('/faculty'); await expect(f.getByTestId('course-card').first()).toBeVisible({ timeout: 60_000 });
  await caption(f, 'Faculty: My courses, with course outcomes and the CO-PO matrix'); await pause(f, 3000);
  await f.getByTestId('course-card').filter({ hasText: 'CS4101' }).getByRole('link').click(); await expect(f.getByRole('grid')).toBeVisible({ timeout: 60_000 }); await pause(f, 3500);
  await f.getByRole('link', { name: 'Assessments' }).click(); await expect(f.getByTestId('assessment-row').first()).toBeVisible({ timeout: 60_000 }); await caption(f, 'Assessments across all their courses'); await pause(f, 2500);
  await f.getByRole('button', { name: '+ Create assessment' }).click();
  const dlg = f.getByRole('dialog', { name: 'Create an assessment' });
  await dlg.getByLabel('Course').selectOption({ label: 'CS4101 Capstone' }); await dlg.getByLabel('Title').fill(DEMO); await pause(f, 1000);
  await dlg.getByRole('button', { name: 'Create draft' }).click(); await f.waitForURL(/assessments\/[0-9a-f-]{36}$/);
  await caption(f, 'Step 1 · Basics (autosaves as you type)'); await pause(f, 1500);
  await f.getByRole('button', { name: /^Team/ }).click();
  await f.getByLabel('Opens').fill('2027-01-12T09:00'); await f.getByLabel('Due').fill('2027-02-12T17:00'); await f.getByLabel('Team lock date').fill('2027-02-02T17:00');
  await f.getByLabel('Weight in final grade').fill('40');
  await f.getByLabel('Brief for students').pressSequentially('Build a working prototype that solves a real campus problem. Submit your report, code link and a 3-minute demo video.', { delay: 12 });
  await pause(f, 2000);
  await f.getByRole('button', { name: 'Next: Rubric and outcomes' }).click(); await caption(f, 'Step 2 · Rubric from a programme template, each criterion mapped to a course outcome'); await pause(f, 1500);
  await f.getByLabel('Start from a rubric template').selectOption({ label: 'Capstone project (6 criteria)' }); await pause(f, 3000);
  await f.getByRole('button', { name: 'Next: Viva and publish' }).click(); await expect(f.getByTestId('checklist')).toContainText('Ready to publish', { timeout: 60_000 });
  await caption(f, 'Step 3 · AI viva settings, checklist, then publish'); await pause(f, 2500);
  await f.getByRole('button', { name: 'Sources used' }).click(); await f.mouse.wheel(0, 600); await pause(f, 2500);
  await f.getByRole('button', { name: 'Publish assessment' }).click(); await pause(f, 1500);
  await f.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  await expect(f.getByTestId('assessment-row').filter({ hasText: DEMO })).toContainText('Open', { timeout: 60_000 });
  await caption(f, 'Published: every student in the chosen sections is emailed'); await pause(f, 3500);
  await ctx.close();
});

test('3 · Student and dev mailbox', async ({ browser }) => {
  const seed = await loggedIn(browser, 'diya.malhotra', '/student');
  const cookies = await seed.context().cookies(); await seed.context().close();
  const ctx = await browser.newContext({ recordVideo: { dir: 'demo/raw', size: { width: 1440, height: 900 } }, viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(cookies);
  const s = await ctx.newPage(); await s.goto('/student'); await expect(s.getByTestId('assessment-card').first()).toBeVisible({ timeout: 60_000 });
  await caption(s, 'Student: My assessments, with countdowns'); await pause(s, 3000);
  await s.getByTestId('assessment-card').filter({ hasText: DEMO }).click();
  await expect(s.getByTestId('rubric-row').first()).toBeVisible({ timeout: 60_000 });
  await caption(s, 'The brief: what to submit, how it is marked, deadlines and viva rules'); await pause(s, 3000);
  await s.mouse.wheel(0, 500); await pause(s, 3000);
  await s.goto('/outlook'); const o = s; await expect(o.getByTestId('mail-row').first()).toBeVisible({ timeout: 60_000 });
  await caption(o, '/outlook: every email ProjX sends in the MVP (sign-in codes, invites, new assessments)'); await pause(o, 4000);
  await s.setViewportSize({ width: 390, height: 844 }); await s.goto('/student');
  await caption(s, 'Works on phones too: bottom navigation'); await pause(s, 3500);
  await ctx.close();
});
