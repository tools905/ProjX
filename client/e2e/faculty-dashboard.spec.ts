import { expect, test, type Page } from '@playwright/test';
import { API, loggedIn, myCourseCodes, sessionFor, useRole } from './helpers';

/** F-RPT-06 (dashboard, course switcher, click-through) and F-PROG-12 (faculty course settings: archive, restore, delete). */
const CODE = 'CS4998';
test.describe.configure({ mode: 'serial' });

async function call<T = any>(local: string, method: string, path: string, body?: unknown): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const s = await sessionFor(local);
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j)}`);
  return j as T;
}

let page: Page;
/** Remove the throwaway course whatever happened, so later specs see the seeded courses only. */
async function cleanUp() {
  const term = await call<{ courses: { id: string; code: string }[] }>('vikram.nair', 'GET', '/v1/programme/term');
  const old = term.courses.find((c) => c.code === CODE);
  if (old) await call('vikram.nair', 'DELETE', `/v1/programme/courses/${old.id}`);
}
test.afterAll(cleanUp);
test.beforeAll(async ({ browser }) => {
  // A throwaway course for Prof. Divya Menon, created by the programme admin (faculty cannot create courses).
  await cleanUp();
  const c = await call<{ id: string }>('vikram.nair', 'POST', '/v1/programme/courses', { code: CODE, name: 'Dashboard test course', credits: 3, sections: ['E2E Sec Z'] });
  const people = await call<{ people: { id: string; email: string }[] }>('vikram.nair', 'GET', '/v1/programme/people');
  const divya = people.people.find((p) => p.email.startsWith('divya.menon@'))!;
  await call('vikram.nair', 'PUT', `/v1/programme/courses/${c.id}/staff`, { staff: [{ userId: divya.id, isOwner: true }] });
  page = await loggedIn(browser, 'divya.menon', '/faculty');
});

test('dashboard shows tiles and every course; picking one switches to its own dashboard', async () => {
  await expect(page.getByTestId('dash-tiles')).toBeVisible();
  for (const id of ['project-status', 'ai-panel', 'students-panel']) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId('needs-you')).toHaveCount(0); // what needs faculty lives in the notification bell now
  const mine = await myCourseCodes('divya.menon'); // every course she teaches, the throwaway one included
  expect(mine).toContain(CODE);
  await expect(page.getByTestId('course-row')).toHaveCount(mine.length);
  await page.getByTestId('course-switcher').selectOption({ label: `${CODE} Dashboard test course` });
  await expect(page).toHaveURL(/\/faculty\?course=[0-9a-f-]{36}$/);
  await expect(page.getByTestId('course-card')).toContainText(`Assessments in ${CODE}`);
  await expect(page.getByTestId('course-row')).toHaveCount(0);
});

test('the chosen course follows you to Assessments and Reports, and tiles open filtered views', async () => {
  await page.getByTestId('dash-tiles').getByRole('link', { name: /^Ready to publish/ }).click();
  await expect(page).toHaveURL(/\/faculty\/assessments\?course=.+&stage=ready/);
  await expect(page.getByTestId('no-assessments')).toBeVisible(); // the test course has none yet
  await page.goto('/faculty/assessments?stage=ready'); // all courses
  await expect(page).toHaveURL(/stage=ready/);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Reports' }).click();
  await expect(page).toHaveURL(/\/faculty\/reports\?course=/);
  await expect(page.getByTestId('course-switcher')).toHaveValue(/[0-9a-f-]{36}/);
  await page.goto('/faculty/reports?tab=grievances');
  await expect(page.getByRole('tab', { name: /Grievances/ })).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('course-switcher').selectOption({ value: '' }); // back to all courses
  await expect(page).not.toHaveURL(/course=/);
});

test('settings: outcomes save straight away, then the course is archived and restored', async () => {
  await page.goto('/faculty/settings?tab=courses');
  const card = page.getByTestId('settings-course').filter({ hasText: CODE });
  await card.getByRole('button', { name: 'Set up outcomes' }).click();
  await expect(page).toHaveURL(/tab=outcomes&course=/);
  await page.getByRole('button', { name: '+ Add outcome' }).click();
  await page.getByLabel('CO1 statement').fill('Design and evaluate a working system end to end');
  await page.getByText('Map to programme outcomes').click(); // optional section, closed while nothing is mapped
  await page.getByLabel('CO1 to PO1 weightage').fill('100');
  await page.getByRole('button', { name: 'Save outcomes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Course outcomes saved' })).toBeVisible();
  const outcomes = await call<{ cos: { status: string }[] }>('divya.menon', 'GET', `/v1/courses/${new URL(page.url()).searchParams.get('course')}/outcomes`);
  expect(outcomes.cos.map((c) => c.status)).toEqual(['approved']);

  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'Courses' }).click();
  await page.getByTestId('settings-course').filter({ hasText: CODE }).getByRole('button', { name: 'Archive or delete' }).click();
  const dlg = page.getByRole('dialog', { name: `Archive or delete ${CODE}` });
  await expect(dlg.getByRole('radio', { name: /Archive/ })).toBeChecked();
  await dlg.getByRole('button', { name: 'Archive course' }).click();
  await expect(page.getByTestId('archived-course').filter({ hasText: CODE })).toBeVisible();
  await page.goto('/faculty');
  await expect(page.getByTestId('course-row')).toHaveCount(1); // archived courses leave the dashboard

  await page.goto('/faculty/settings?tab=courses');
  await page.getByTestId('archived-course').filter({ hasText: CODE }).getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('settings-course').filter({ hasText: CODE })).toBeVisible();
});

test('settings: permanent delete needs the course code typed', async () => {
  await page.getByTestId('settings-course').filter({ hasText: CODE }).getByRole('button', { name: 'Archive or delete' }).click();
  const dlg = page.getByRole('dialog', { name: `Archive or delete ${CODE}` });
  await dlg.getByRole('radio', { name: /Delete permanently/ }).check();
  await expect(dlg.getByTestId('delete-impact')).toContainText('1 course outcome');
  const del = dlg.getByRole('button', { name: 'Delete permanently' });
  await expect(del).toBeDisabled();
  await dlg.getByLabel(`Type ${CODE} to confirm`).fill(CODE);
  await del.click();
  await expect(page.getByRole('status').filter({ hasText: `${CODE} deleted permanently` })).toBeVisible();
  await expect(page.getByText(CODE)).toHaveCount(0);
});

test('faculty cannot create courses or change a course they do not teach', async () => {
  await useRole('divya.menon', 'faculty');
  const s = await sessionFor('divya.menon');
  const create = await fetch(`${API}/v1/programme/courses`, { method: 'POST', headers: { Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'CS4997', name: 'Nope', credits: 3, sections: ['X'] }) });
  expect(create.status).toBe(403);
  const theirs = (await call<{ courses: { id: string; code: string }[] }>('vikram.nair', 'GET', '/v1/programme/term')).courses.find((c) => c.code === 'CS4101')!;
  const archive = await fetch(`${API}/v1/faculty/courses/${theirs.id}/archive`, { method: 'POST', headers: { Authorization: `Bearer ${s.access_token}` } });
  expect(archive.status).toBe(403);
  const filtered = await fetch(`${API}/v1/faculty/overview?courseId=${theirs.id}`, { headers: { Authorization: `Bearer ${s.access_token}` } });
  expect(filtered.status).toBe(403);
});
