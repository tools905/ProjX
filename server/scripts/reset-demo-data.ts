/**
 * Clears test clutter so the demo stays small: every assessment (and with it teams, submissions, evaluations,
 * grievances), the test batches created by automated tests, and test students who belonged only to those batches.
 * Keeps the seeded base: programmes, courses, CSE Sec A/B, M.Tech AI, seeded faculty and students.
 *
 * Run: cd server && npx tsx scripts/reset-demo-data.ts --yes
 * WARNING: it changes the shared database (local and deployed use the same Supabase project).
 */
import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import { env } from '../src/env';

const KEEP_SECTIONS = new Set(['CSE Sec A', 'CSE Sec B', 'M.Tech AI', 'Gen AI Batch 4']);

(async () => {
  if (!process.argv.includes('--yes')) { console.log('Dry run. Add --yes to delete.'); }
  const db = new PrismaClient({ datasourceUrl: env.DIRECT_URL });
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const assessments = await db.assessment.count();
  const testSections = await db.section.findMany({ where: { name: { notIn: [...KEEP_SECTIONS] } }, include: { enrolments: true } });
  const testSectionIds = new Set(testSections.map((s) => s.id));
  const candidateIds = [...new Set(testSections.flatMap((s) => s.enrolments.map((e) => e.userId)))];
  const candidates = await db.user.findMany({ where: { id: { in: candidateIds } }, include: { enrolments: true, courseStaff: true, adminOf: true } });
  const testUsers = candidates.filter((u) => !u.courseStaff.length && !u.adminOf.length && u.enrolments.every((e) => testSectionIds.has(e.sectionId)));
  console.log(`assessments: ${assessments} · test batches: ${testSections.map((s) => s.name).join(', ') || 'none'} · test students: ${testUsers.length}`);
  if (!process.argv.includes('--yes')) { await db.$disconnect(); return; }

  await db.assessment.deleteMany({});
  await db.section.deleteMany({ where: { id: { in: [...testSectionIds] } } });
  for (const u of testUsers) {
    await db.user.delete({ where: { id: u.id } }).catch(() => undefined);
    await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
  }
  console.log('done');
  await db.$disconnect();
})();
