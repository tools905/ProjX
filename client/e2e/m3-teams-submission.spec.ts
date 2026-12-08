import { expect, test, type Page } from '@playwright/test';
import { API, loggedIn, sessionFor, useRole } from './helpers';

const RUN = Date.now().toString(36);
const TITLE = `E2E Team project ${RUN}`;
const TEAM = `Alpha ${RUN}`;
test.describe.configure({ mode: 'serial' });

/** Calls the API as a seeded user. */
async function call<T = any>(local: string, method: string, path: string, body?: unknown): Promise<T> {
  const s = await sessionFor(local);
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j)}`);
  return j as T;
}
const STARTED = Date.now();
/** Emails to `to` with this subject sent during this run (the dev outbox keeps earlier runs too). */
const mail = async (to: string, subject: string | RegExp) => {
  const r = await (await fetch(`${API}/v1/dev/outbox?to=${to}&limit=100`)).json();
  return (r.items as { subject: string; text: string; createdAt: string }[]).filter((m) => new Date(m.createdAt).getTime() >= STARTED - 5000 && (typeof subject === 'string' ? m.subject === subject : subject.test(m.subject)));
};
const iso = (h: number) => new Date(Date.now() + h * 36e5).toISOString();

/** A published assessment on CS4101 (faculty r.menon), built through the API so each journey starts clean. */
async function makeAssessment(o: { title: string; mode: 'team' | 'individual'; opensAt: string; dueAt: string; teamLockAt?: string; late?: unknown; sections?: string[]; items?: unknown[] }) {
  const courses = await call<{ items: { id: string; code: string }[] }>('r.menon', 'GET', '/v1/faculty/courses');
  const course = courses.items.find((c) => c.code === 'CS4101')!;
  const { id } = await call('r.menon', 'POST', '/v1/assessments', { courseId: course.id, title: o.title });
  let a = await call('r.menon', 'GET', `/v1/assessments/${id}`);
  const sectionIds = a.sections.filter((s: { name: string }) => !o.sections || o.sections.includes(s.name)).map((s: { id: string }) => s.id);
  await call('r.menon', 'PATCH', `/v1/assessments/${id}`, { mode: o.mode, opensAt: o.opensAt, dueAt: o.dueAt, sectionIds, brief: 'Build something useful.', latePolicy: o.late ?? null,
    ...(o.mode === 'team' ? { teamMin: 2, teamMax: 3, teamLockAt: o.teamLockAt } : {}) });
  const t = a.templates.find((x: { name: string }) => x.name.startsWith('Capstone'));
  const cos = a.cos.filter((c: { status: string }) => c.status === 'approved');
  // Weightage-based rubric (F-RUB-01): total marks plus a weightage per criterion, as pilot-evaluation.spec.ts does.
  const totalMarks = t.criteria.reduce((n: number, c: { marks: number }) => n + c.marks, 0);
  await call('r.menon', 'PUT', `/v1/assessments/${id}/rubric`, { totalMarks, criteria: t.criteria.map((c: { name: string; marks: number; description: string }, i: number) => ({ name: c.name, description: c.description, weightPct: (c.marks / totalMarks) * 100, courseOutcomeId: cos[i % cos.length].id, levels: null })) });
  if (o.items) await call('r.menon', 'PUT', `/v1/assessments/${id}/deliverables`, { items: o.items });
  await call('r.menon', 'PUT', `/v1/assessments/${id}/judging`, { understanding: { summary: 'Students build something useful and explain the design choices they made.' }, guides: [], similarityThreshold: 40, similarityPenaltyPct: 20 });
  a = await call('r.menon', 'POST', `/v1/assessments/${id}/publish`);
  return a as { id: string; deliverables: { id: string; kind: string; label: string; required: boolean; config: unknown; help: string }[] };
}

let A: Awaited<ReturnType<typeof makeAssessment>>;
let fac: Page;
test.beforeAll(async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  A = await makeAssessment({ title: TITLE, mode: 'team', opensAt: iso(-1), teamLockAt: iso(48), dueAt: iso(120), sections: ['CSE Sec A', 'CSE Sec B'] });
  fac = await loggedIn(browser, 'r.menon', `/faculty/assessments/${A.id}`);
});

test('faculty adds a written answer to "What students submit" like a form field', async () => {
  const box = fac.getByTestId('deliverables');
  await expect(box.getByTestId('deliverable')).toHaveCount(2); // the default set: project files + repository
  await expect(box.getByText('Students can see this list')).toBeVisible();
  await box.getByRole('button', { name: '+ Written answer' }).click();
  await box.getByLabel('Item 3 name').fill('Reflection');
  await box.getByLabel('Item 3 word limit').fill('50');
  await box.getByRole('button', { name: 'Save what to submit' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Why are you changing what students submit?' });
  await dlg.getByLabel('Reason for the change').fill('Added a short reflection');
  await dlg.getByRole('button', { name: 'Save change' }).click();
  await expect(box.getByRole('status')).toHaveText('Saved');
  A = await call('r.menon', 'GET', `/v1/assessments/${A.id}`);
  expect(A.deliverables.map((d) => d.label)).toEqual(['Project files', 'Code repository', 'Reflection']);
});

test('students form a team: invite a classmate from the same section, accept', async ({ browser }) => {
  const kiran = await loggedIn(browser, 'kiran.patel', `/student/assessments/${A.id}`);
  const card = kiran.getByTestId('team-card');
  await expect(kiran.getByTestId('next-step')).toContainText('Form or join a team');
  await card.getByTestId('create-team').click();
  const dlg = kiran.getByTestId('create-team-dialog');
  await dlg.getByLabel('Team name').fill(TEAM);
  await dlg.getByRole('button', { name: 'Create team' }).click();
  await expect(card.getByTestId('team-name')).toHaveText(TEAM);
  await expect(card.getByText('Your team needs 1 more member.')).toBeVisible();
  // A team below the minimum size cannot submit yet.
  await kiran.goto(`/student/assessments/${A.id}/submit`);
  await expect(kiran.getByTestId('checklist')).toContainText('Your team needs at least 2 members (you have 1)');
  await kiran.goto(`/student/assessments/${A.id}`);

  await card.getByRole('button', { name: '+ Invite a classmate' }).click();
  const inv = kiran.getByRole('dialog', { name: 'Invite a classmate' });
  await inv.getByLabel('Search classmates').fill('Vikram Singh'); // Sec B: not offered (same-section rule)
  await expect(inv.getByText('No one matches.')).toBeVisible();
  await inv.getByLabel('Search classmates').fill('Meera');
  await inv.getByTestId('classmate').filter({ hasText: 'Meera Krishnan' }).getByRole('button', { name: 'Invite' }).click();
  await expect(card.getByTestId('pending-invite')).toContainText('Meera Krishnan');
  expect((await mail('meera.krishnan', `Kiran Patel invited you to join “${TEAM}”`)).length).toBe(1);

  const meera = await loggedIn(browser, 'meera.krishnan', '/student');
  await expect(meera.getByTestId('assessment-card').filter({ hasText: TITLE }).getByTestId('next')).toContainText('You have a team invite');
  await meera.getByTestId('assessment-card').filter({ hasText: TITLE }).click();
  await meera.getByTestId('invite').getByRole('button', { name: 'Accept and join' }).click();
  await expect(meera.getByTestId('team-card').getByTestId('member')).toHaveCount(2);
  await expect(meera.getByTestId('primary-action')).toHaveText('Submit work');
});

test('team submits: upload with fingerprint, fake file rejected, repo pinned, parts claimed, receipt emailed', async ({ browser }) => {
  const kiran = await loggedIn(browser, 'kiran.patel', `/student/assessments/${A.id}/submit`);
  await kiran.getByLabel('Upload Project files').setInputFiles('e2e/fixtures/fake.pdf');
  await expect(kiran.getByRole('status').filter({ hasText: 'doesn’t look like a real .pdf file' })).toBeVisible();
  await expect(kiran.getByTestId('file')).toHaveCount(0);
  await kiran.getByLabel('Upload Project files').setInputFiles('e2e/fixtures/report.pdf');
  await expect(kiran.getByTestId('file').filter({ hasText: 'report.pdf' })).toContainText('Fingerprinted');

  await kiran.getByLabel('Code repository').fill('https://github.com/octocat/definitely-not-a-repo-xyz');
  await kiran.getByRole('button', { name: 'Check and add' }).click();
  await expect(kiran.getByRole('status').filter({ hasText: 'We can’t see this repository' })).toBeVisible();
  await kiran.getByLabel('Code repository').fill('https://github.com/octocat/Hello-World');
  await kiran.getByRole('button', { name: 'Check and add' }).click();
  await expect(kiran.getByTestId('repo')).toContainText('octocat/Hello-World');

  await kiran.getByLabel('Reflection').fill('We built a booking app and learned to split the work early.');
  await kiran.getByLabel('Reflection').blur();
  await kiran.getByRole('button', { name: '+ Add a part I built' }).click();
  await kiran.getByLabel('Part 1 name').fill('Backend API');
  await expect(kiran.getByTestId('checklist').getByText('○ Meera must claim at least one part', { exact: true })).toBeVisible(); // Kiran's part is saved

  const meera = await loggedIn(browser, 'meera.krishnan', `/student/assessments/${A.id}/submit`);
  await expect(meera.getByLabel('Part 1 name')).toHaveValue('Backend API');
  await meera.getByRole('button', { name: '+ Add a part I built' }).click();
  await meera.getByLabel('Part 2 name').fill('Mobile screens');
  await expect(meera.getByTestId('checklist')).toContainText('Everyone has claimed a part');
  await meera.getByRole('checkbox', { name: /own work/ }).check();
  await expect(meera.getByTestId('checklist')).toContainText('Waiting for Kiran');

  // Kiran edits after Meera ticked: her tick is cleared and she is emailed to confirm again.
  await kiran.reload();
  await kiran.getByLabel('Reflection').fill('We built a booking app, split the work early and tested every part.');
  await kiran.getByLabel('Reflection').blur();
  await expect.poll(async () => (await mail('meera.krishnan', `Please confirm again: ${TITLE}`)).length).toBe(1);
  await meera.reload();
  await meera.getByRole('checkbox', { name: /own work/ }).check();
  await expect(meera.getByTestId('checklist')).toContainText('Waiting for Kiran');
  await kiran.reload();
  await kiran.getByRole('checkbox', { name: /own work/ }).check();
  await expect(kiran.getByTestId('checklist')).toContainText('Everyone confirmed it is their own work');
  const t0 = Date.now();
  await kiran.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(kiran.getByTestId('receipt-code')).toHaveText(/^PX-\d{6}-[0-9A-F]{8}$/);
  expect(Date.now() - t0).toBeLessThan(5000); // receipt in < 5 s (M3 exit)
  await expect(kiran.getByTestId('receipt')).toContainText('On time');
  await expect(kiran.getByTestId('receipt')).toContainText('octocat/Hello-World');
  await expect(kiran.getByTestId('processing')).toContainText('Every file is readable');
  const code = await kiran.getByTestId('receipt-code').innerText();
  for (const who of ['kiran.patel', 'meera.krishnan']) {
    await expect.poll(async () => (await mail(who, `Receipt: ${TITLE}`)).length).toBe(1); // sent just after the receipt is shown
    const m = await mail(who, `Receipt: ${TITLE}`);
    expect(m[0]?.text).toContain(code);
    expect(m[0]?.text).toMatch(/report\.pdf: SHA-256 [0-9a-f]{64}/);
  }
});

test('a teammate disputes a claim; faculty give the part to someone else', async ({ browser }) => {
  const meera = await loggedIn(browser, 'meera.krishnan', `/student/assessments/${A.id}/submit`);
  const claim = meera.getByTestId('claim').filter({ hasText: 'Backend API' });
  await claim.getByRole('button', { name: 'Dispute' }).click();
  const dlg = meera.getByRole('dialog', { name: 'Dispute this claim' });
  await dlg.getByLabel('What is wrong with this claim?').fill('I wrote most of the API endpoints.');
  await dlg.getByRole('button', { name: 'Send dispute' }).click();
  await expect(claim).toContainText('Disputed');
  expect((await mail('kiran.patel', 'Claim disputed: “Backend API”')).length).toBe(1);
  expect((await mail('r.menon', `Claim disputed in ${TEAM}: “Backend API”`)).length).toBe(1);

  await fac.goto(`/faculty/assessments/${A.id}/students?tab=teams`);
  const d = fac.getByTestId('dispute').filter({ hasText: TEAM });
  await expect(d).toContainText('I wrote most of the API endpoints.');
  await d.getByLabel('Give Backend API to').selectOption({ label: 'Meera Krishnan' });
  await expect(fac.getByTestId('dispute')).toHaveCount(0);
  await expect(fac.getByTestId('team').filter({ hasText: TEAM })).toContainText('Backend API (Meera)');
  await meera.reload();
  await expect(meera.getByTestId('claim').filter({ hasText: 'Backend API' })).toContainText('Faculty gave “Backend API” to Meera Krishnan.');
});

test('a newly required item after publishing flags the submission and emails the team', async ({ browser }) => {
  await fac.goto(`/faculty/assessments/${A.id}`);
  const box = fac.getByTestId('deliverables');
  await box.getByRole('button', { name: '+ Link' }).click();
  await box.getByLabel('Item 4 name').fill('Demo video');
  await box.getByLabel('Item 4 required').check();
  await box.getByRole('button', { name: 'Save what to submit' }).click();
  const dlg = fac.getByRole('dialog', { name: 'Why are you changing what students submit?' });
  await dlg.getByLabel('Reason for the change').fill('Please add a 2 minute demo video');
  await dlg.getByRole('button', { name: 'Save change' }).click();
  await expect(fac.getByRole('status').filter({ hasText: '1 submission need an update' })).toBeVisible();
  expect((await mail('meera.krishnan', `Update needed: ${TITLE}`)).length).toBe(1);

  const kiran = await loggedIn(browser, 'kiran.patel', `/student/assessments/${A.id}/submit`);
  await expect(kiran.getByTestId('needs-update')).toBeVisible();
  await kiran.getByRole('button', { name: 'Replace submission' }).click();
  await kiran.getByRole('dialog', { name: 'Are you sure?' }).getByRole('button', { name: 'Replace submission' }).click();
  await expect(kiran.getByTestId('checklist')).toContainText('Add demo video');
  await expect(kiran.getByText(/stays your active submission/)).toBeVisible();
});

test('tracker: statuses, a manual nudge with a 12 h cooldown, auto-nudge toggle', async () => {
  await fac.goto(`/faculty/assessments/${A.id}/students`);
  await expect(fac.getByTestId('kpis')).toContainText('Submitted');
  const row = fac.getByTestId('tracker-row').filter({ hasText: 'Arjun Reddy' });
  await expect(row).toContainText('No team');
  await expect(fac.getByTestId('tracker-row').filter({ hasText: 'Kiran Patel' })).toContainText('Needs update');
  await row.getByRole('button', { name: 'Nudge' }).click();
  await expect(fac.getByRole('status').filter({ hasText: 'Nudge sent to 1 student' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Nudge' })).toBeDisabled();
  expect((await mail('arjun.reddy', `Reminder: ${TITLE}`))[0]?.text).toContain('not on a team');
  await fac.getByLabel('Automatic nudges').uncheck();
  await expect(fac.getByRole('status').filter({ hasText: 'Automatic nudges off' })).toBeVisible();
  expect((await call('r.menon', 'GET', `/v1/assessments/${A.id}/tracker`)).autoNudges).toBe(false);
  await fac.getByLabel('Automatic nudges').check();
});

test('teams lock at the lock date; faculty place a student left without a team', async ({ browser }) => {
  await call('r.menon', 'PATCH', `/v1/assessments/${A.id}`, { teamLockAt: iso(-0.1) });
  await fetch(`${API}/v1/dev/sweep`, { method: 'POST' });
  expect((await mail('r.menon', `Teams locked: ${TITLE}`)).length).toBe(1);
  const arjun = await loggedIn(browser, 'arjun.reddy', `/student/assessments/${A.id}`);
  await expect(arjun.getByTestId('team-card')).toContainText('Teams are locked. Your faculty will place you');

  await fac.goto(`/faculty/assessments/${A.id}/students?tab=teams`);
  await expect(fac.getByTestId('lock')).toContainText('Locked');
  await fac.getByTestId('unassigned').getByLabel('Place Arjun Reddy').selectOption({ label: `${TEAM} (2/3)` });
  await expect(fac.getByTestId('team').filter({ hasText: TEAM })).toContainText('Arjun Reddy');
  expect((await mail('arjun.reddy', `You are on “${TEAM}”`)).length).toBe(1);
  await arjun.reload();
  await expect(arjun.getByTestId('team-card').getByTestId('member')).toHaveCount(3);
  await expect(arjun.getByTestId('team-card').getByRole('button', { name: 'Leave team' })).toHaveCount(0);
});

test('individual work after the due date is accepted as late with the penalty on the receipt', async ({ browser }) => {
  const title = `E2E Late essay ${RUN}`;
  const a = await makeAssessment({ title, mode: 'individual', opensAt: '2026-12-01T10:00:00.000Z', dueAt: iso(-2), sections: ['CSE Sec A'],
    late: { allowed: true, graceDays: 3, penaltyPctPerDay: 10 }, items: [{ kind: 'text', label: 'Essay', help: '', required: true, config: { long: true, maxWords: 20 } }] });
  const rahul = await loggedIn(browser, 'rahul.gupta', `/student/assessments/${a.id}/submit`);
  await expect(rahul.getByText(/Late work is accepted now with 10% off/)).toBeVisible();
  await rahul.getByLabel('Essay').fill('word '.repeat(25));
  await rahul.getByLabel('Essay').blur();
  await expect(rahul.getByTestId('checklist')).toContainText('Essay is 25 words. The limit is 20.');
  await rahul.getByLabel('Essay').fill('A short essay about databases and why indexes matter.');
  await rahul.getByLabel('Essay').blur();
  await expect(rahul.getByText(/By submitting, you confirm this is (your|your team’s) own work/)).toBeVisible(); // Submit records the declaration (F-SUB-01, 5 Dec 2026)
  await rahul.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(rahul.getByTestId('receipt')).toContainText('Late · 1 day · 10% off');
  await rahul.goto('/student');
  await expect(rahul.getByTestId('assessment-card').filter({ hasText: title }).getByTestId('next')).toContainText('Submitted late');
});
