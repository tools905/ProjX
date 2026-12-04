import { expect, test } from '@playwright/test';
import { loggedIn, useRole } from './helpers';

/**
 * Faculty results view: heatmap ranking (filter, search, sort) and the project profile slider
 * (team members, mark bars with Model A/B, inline mark change, next/previous).
 * Needs the demo projects: cd server && npx tsx scripts/seed-demo-projects.ts
 */
test('results interactions', async ({ browser }) => {
  await useRole('r.menon', 'faculty');
  const p = await loggedIn(browser, 'r.menon', '/faculty/assessments');
  const card = p.getByTestId('assessment-row').filter({ hasText: 'GenAI Customer Support Assistant' });
  await p.getByTestId('assessment-row').first().waitFor({ timeout: 30_000 }).catch(() => undefined);
  test.skip(!(await card.count()), 'Run scripts/seed-demo-projects.ts first');
  await card.getByRole('link', { name: /Results|Review/ }).click();
  const rows = p.getByTestId('rank-row');
  await expect(rows).toHaveCount(3);
  // filter, search, sort
  await p.getByTestId('rank-filter').getByRole('button', { name: /^Check/ }).click();
  await expect(rows).toHaveCount(2);
  await p.getByTestId('rank-filter').getByRole('button', { name: /^All/ }).click();
  await p.getByLabel('Search the ranking').fill('diya');
  await expect(rows).toHaveCount(1); await expect(rows.first()).toContainText('Team Nova');
  await p.getByLabel('Search the ranking').fill('');
  await p.getByRole('button', { name: /^Final/ }).click(); // high to low
  await expect(rows.first()).toContainText('Team Nova');
  await p.getByRole('button', { name: /^Final/ }).click(); // low to high
  await expect(rows.first()).toContainText('Team Pulse');
  await p.getByRole('button', { name: /^#/ }).click();
  // open the slider by clicking anywhere on a row
  await rows.nth(1).click();
  const ev = p.getByTestId('evaluation');
  await expect(p.getByRole('dialog', { name: 'Team Orbit' })).toBeVisible();
  await expect(ev.getByTestId('score')).toHaveCount(4);
  await expect(ev.getByTestId('member')).toHaveCount(2);
  // expand a criterion and change its mark inline, then put the AI mark back
  const c = ev.getByTestId('score').first();
  await c.getByRole('button', { expanded: false }).first().click();
  await c.getByRole('button', { name: 'Change mark' }).click();
  await c.getByLabel(/Mark \(out of/).fill('2');
  await c.getByLabel(/Why\?/).fill('Retrieval design is described well in section 2.');
  await c.getByRole('button', { name: 'Save' }).click();
  await expect(c.getByText('Changed', { exact: true })).toBeVisible();
  await expect(rows.nth(1).locator('td.heat').first()).toContainText('2*');
  await c.getByRole('button', { name: 'Change mark' }).click();
  await c.getByRole('button', { name: 'Use the AI mark' }).click();
  await expect(c.getByText('Changed', { exact: true })).toHaveCount(0);
  // next / previous, by button and keyboard
  await p.getByRole('button', { name: 'Next project' }).click();
  await expect(p.getByRole('dialog', { name: 'Team Pulse' })).toBeVisible();
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
  await expect(p.getByRole('dialog', { name: 'Team Nova' })).toBeVisible();
  await expect(p.getByRole('button', { name: 'Previous project' })).toBeDisabled();
});
