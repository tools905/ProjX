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
/** Visible mouse pointer + click ripple for recordings (Playwright clicks move the real mouse). */
const CURSOR = `(() => {
  const add = () => {
    if (document.getElementById('demo-cursor')) return;
    const c = document.createElement('div'); c.id = 'demo-cursor';
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 9.5-6.6 1.4 3.9 7.3-2.7 1.4-3.9-7.3L4 19z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);transition:transform .35s cubic-bezier(.2,.8,.2,1);filter:drop-shadow(0 2px 3px #0005)';
    document.documentElement.appendChild(c);
    const st = document.createElement('style');
    st.textContent = '@keyframes demo-rip{from{transform:translate(-50%,-50%) scale(.3);opacity:.9}to{transform:translate(-50%,-50%) scale(1.8);opacity:0}}.demo-rip{position:fixed;width:34px;height:34px;border-radius:50%;background:#bada55aa;border:2px solid #2f6b3e;pointer-events:none;z-index:2147483646;animation:demo-rip .55s ease-out forwards}';
    document.documentElement.appendChild(st);
    addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + (e.clientX - 3) + 'px,' + (e.clientY - 2) + 'px)'; }, true);
    addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = 'demo-rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();`;
const recording = async (browser: import('@playwright/test').Browser, cookies: import('@playwright/test').Cookie[]) => {
  const ctx = await browser.newContext({ recordVideo: { dir: 'demo/raw', size: { width: 1440, height: 900 } }, viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(CURSOR);
  await ctx.addCookies(cookies);
  return ctx;
};
/** Glide the pointer to an element, pause so the viewer sees it, then click. */
const click = async (l: import('@playwright/test').Locator) => {
  const page = l.page();
  await l.scrollIntoViewIfNeeded();
  const b = await l.boundingBox();
  if (b) { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 }); await page.waitForTimeout(450); }
  await l.click();
};
const DEMO = `Demo: Capstone final submission ${new Date().toISOString().slice(11, 16).replace(':', '')}`;

test('1 · Programme admin', async ({ browser }) => {
  const seed = await loggedIn(browser, 'vikram.nair', '/admin');
  const cookies = await seed.context().cookies(); await seed.context().close();
  const ctx = await recording(browser, []);
  const p = await ctx.newPage();
  await p.goto('/login'); await caption(p, 'Sign in with a university email; a 6-digit code arrives by email'); await pause(p, 1500);
  await click(p.getByLabel('University email'));
  await p.getByLabel('University email').pressSequentially('vikram.nair@demo.projx.in', { delay: 40 }); await pause(p, 800);
  await p.mouse.move(1080, 470, { steps: 12 }); await pause(p, 800);
  await ctx.addCookies(cookies); await p.goto('/admin');
  await expect(p.getByRole('heading', { name: 'Needs your attention' })).toBeVisible({ timeout: 60_000 });
  await caption(p, 'Programme dashboard: what needs the admin, and progress by course'); await pause(p, 3500);
  const review = p.getByRole('button', { name: 'Review and approve' }).first();
  if (await review.count()) { await caption(p, 'Approve course outcomes in one click, without leaving the dashboard'); await click(review); await pause(p, 3500); await p.keyboard.press('Escape'); }
  await click(p.getByRole('link', { name: 'Students' })); await expect(p.getByTestId('batch').first()).toBeVisible({ timeout: 60_000 }); await caption(p, 'Students: rosters by section, search, add, edit, remove'); await pause(p, 2500);
  await p.getByLabel('Search students').fill('Meera'); await pause(p, 2000); await p.getByLabel('Search students').fill('');
  await caption(p, 'Import a CSV or Excel file: columns are matched and bad rows explained');
  await click(p.getByRole('button', { name: 'Import' })); await pause(p, 1200);
  const w = p.getByRole('dialog', { name: 'Import students' });
  await w.locator('#imp-file').setInputFiles('e2e/fixtures/roster-3-bad.csv'); await pause(p, 1000);
  await click(w.getByRole('button', { name: 'Upload' })); await expect(w.locator('#map-rollNo')).toBeVisible(); await pause(p, 2500);
  await click(w.getByRole('button', { name: 'Check rows' }));
  await expect(w.getByTestId('bad-row').first()).toBeVisible({ timeout: 60_000 }).catch(() => undefined); await pause(p, 4000);
  await click(w.getByRole('button', { name: 'Cancel' }));
  await click(p.getByRole('link', { name: 'Settings' })); await expect(p.getByTestId('course-row').first()).toBeVisible({ timeout: 60_000 }); await caption(p, 'Settings: term and courses, people, policies, outcomes, rubric templates'); await pause(p, 2500);
  for (const t of ['People and roles', 'Policies', 'Outcomes', 'Rubric templates']) { await click(p.getByRole('link', { name: t })); await pause(p, 2300); }
  await click(p.getByRole('link', { name: 'Policies' })); await p.mouse.wheel(0, 700); await pause(p, 2500);
  await ctx.close();
});

test('2 · Faculty', async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  const seed = await loggedIn(browser, 'r.menon', '/faculty');
  const cookies = await seed.context().cookies(); await seed.context().close();
  const ctx = await recording(browser, cookies);
  const f = await ctx.newPage(); await f.goto('/faculty'); await expect(f.getByTestId('course-card').first()).toBeVisible({ timeout: 60_000 });
  await caption(f, 'Faculty: My courses, with course outcomes and the CO-PO matrix'); await pause(f, 3000);
  await click(f.getByTestId('course-card').filter({ hasText: 'CS4101' }).getByRole('link')); await expect(f.getByRole('grid')).toBeVisible({ timeout: 60_000 }); await pause(f, 3500);
  await click(f.getByRole('link', { name: 'Assessments' })); await expect(f.getByTestId('assessment-row').first()).toBeVisible({ timeout: 60_000 }); await caption(f, 'Assessments across all their courses'); await pause(f, 2500);
  await click(f.getByRole('button', { name: '+ Create assessment' }));
  const dlg = f.getByRole('dialog', { name: 'Create an assessment' });
  await dlg.getByLabel('Course').selectOption({ label: 'CS4101 Capstone' }); await dlg.getByLabel('Title').fill(DEMO); await pause(f, 1000);
  await click(dlg.getByRole('button', { name: 'Create draft' })); await f.waitForURL(/assessments\/[0-9a-f-]{36}$/);
  await caption(f, 'Step 1 · Basics (autosaves as you type)'); await pause(f, 1500);
  await click(f.getByRole('button', { name: /^Team/ }));
  await f.getByLabel('Opens').fill('2027-01-12T09:00'); await f.getByLabel('Due').fill('2027-02-12T17:00'); await f.getByLabel('Team lock date').fill('2027-02-02T17:00');
  await f.getByLabel('Weight in final grade').fill('40');
  await f.getByLabel('Brief for students').pressSequentially('Build a working prototype that solves a real campus problem. Submit your report, code link and a 3-minute demo video.', { delay: 12 });
  await pause(f, 2000);
  await click(f.getByRole('button', { name: 'Next: Rubric and outcomes' })); await caption(f, 'Step 2 · Rubric from a programme template, each criterion mapped to a course outcome'); await pause(f, 1500);
  await f.getByLabel('Start from a rubric template').selectOption({ label: 'Capstone project (6 criteria)' }); await pause(f, 3000);
  await click(f.getByRole('button', { name: 'Next: Viva and publish' })); await expect(f.getByTestId('checklist')).toContainText('Ready to publish', { timeout: 60_000 });
  await caption(f, 'Step 3 · AI viva settings, checklist, then publish'); await pause(f, 2500);
  await click(f.getByRole('button', { name: 'Sources used' })); await f.mouse.wheel(0, 600); await pause(f, 2500);
  await click(f.getByRole('button', { name: 'Publish assessment' })); await pause(f, 1500);
  await click(f.getByRole('dialog').getByRole('button', { name: 'Publish' }));
  await expect(f.getByTestId('assessment-row').filter({ hasText: DEMO })).toContainText('Open', { timeout: 60_000 });
  await caption(f, 'Published: every student in the chosen sections is emailed'); await pause(f, 3500);
  await ctx.close();
});

test('3 · Student and dev mailbox', async ({ browser }) => {
  const seed = await loggedIn(browser, 'diya.malhotra', '/student');
  const cookies = await seed.context().cookies(); await seed.context().close();
  const ctx = await recording(browser, cookies);
  const s = await ctx.newPage(); await s.goto('/student'); await expect(s.getByTestId('assessment-card').first()).toBeVisible({ timeout: 60_000 });
  await caption(s, 'Student: My assessments, with countdowns'); await pause(s, 3000);
  await click(s.getByTestId('assessment-card').filter({ hasText: DEMO }));
  await expect(s.getByTestId('rubric-row').first()).toBeVisible({ timeout: 60_000 });
  await caption(s, 'The brief: what to submit, how it is marked, deadlines and viva rules'); await pause(s, 3000);
  await s.mouse.wheel(0, 500); await pause(s, 3000);
  await ctx.close();
});
