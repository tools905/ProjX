import { config } from 'dotenv';
import { join } from 'node:path';
import { PrismaClient, type Role } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_POLICY } from '@projx/shared';
import { ALSO_IN, BATCHES, CAPSTONE_COS, COURSES, DBMS_COS, GENAI_COS, DOMAIN, INSTITUTION, OUTCOMES, PROGRAMMES, STAFF, TEMPLATES, emailOf, students } from './seed-data';
config({ path: join(__dirname, '../../.env.local') });
config({ path: join(__dirname, '../../../.env') });

const db = new PrismaClient();
const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

/** Seed rows give a 0..3 correlation per PO; stored as weightages (%) that add up to 100 (largest share takes the rounding). */
function weightages(row: readonly number[]) {
  const sum = row.reduce((n, v) => n + v, 0);
  if (!sum) return row.map(() => 0);
  const pct = row.map((v) => Math.floor((v * 100) / sum));
  const top = row.indexOf(Math.max(...row));
  pct[top] = (pct[top] ?? 0) + 100 - pct.reduce((n, v) => n + v, 0);
  return pct;
}

async function chunked<T>(items: T[], size: number, fn: (t: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

/** Idempotent seed for M0 + M1 (prototype data). Safe to re-run. Also run by the API on boot when demo data is missing (DemoSeedService). */
export async function main() {
  const inst = (await db.institution.findFirst({ where: { name: INSTITUTION } }))
    ?? (await db.institution.create({ data: { name: INSTITUTION, domainAllowlist: [DOMAIN] } }));

  // ---- people ----
  const authIds = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    data.users.forEach((u) => u.email && authIds.set(u.email.toLowerCase(), u.id));
    if (data.users.length < 1000) break;
  }
  const people = [...STAFF, ...students()];
  const wanted = new Set(people.map(emailOf));

  // Remove seed students from earlier runs that are no longer in the list.
  const stale = await db.user.findMany({ where: { email: { endsWith: '@' + DOMAIN, notIn: [...wanted] }, memberships: { every: { role: 'student' } } } });
  await chunked(stale, 10, async (u) => { await db.user.delete({ where: { id: u.id } }); await sb.auth.admin.deleteUser(u.id); });

  const idOf = new Map<string, string>();
  await chunked(people, 8, async (p) => {
    const email = emailOf(p);
    let id = authIds.get(email);
    if (!id) {
      const { data, error } = await sb.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name: p.name } });
      if (error) throw new Error(`${email}: ${error.message}`);
      id = data.user.id;
    }
    idOf.set(p.name, id);
    await db.user.upsert({
      where: { id },
      create: { id, institutionId: inst.id, email, name: p.name, rollNo: p.roll ?? null, activeRole: p.roles[0] },
      update: { name: p.name, rollNo: p.roll ?? null, status: 'active' },
    });
  });
  await db.membership.deleteMany({ where: { scopeType: 'institution' } });

  // ---- programmes, outcomes, policy, templates, term, courses ----
  for (const pg of PROGRAMMES) {
    const programme = await db.programme.upsert({
      where: { institutionId_code: { institutionId: inst.id, code: pg.code } },
      create: { institutionId: inst.id, code: pg.code, name: pg.name, adminId: idOf.get(pg.admin)! },
      update: { name: pg.name, adminId: idOf.get(pg.admin)! },
    });
    const member = (userId: string, role: Role) => db.membership.upsert({
      where: { userId_role_scopeType_scopeId: { userId, role, scopeType: 'programme', scopeId: programme.id } },
      create: { userId, role, scopeType: 'programme', scopeId: programme.id }, update: {},
    });
    await member(idOf.get(pg.admin)!, 'programme_admin');

    if (!(await db.outcome.count({ where: { programmeId: programme.id } }))) {
      await db.outcome.createMany({ data: OUTCOMES.map((o, i) => ({ ...o, programmeId: programme.id, position: i, version: 1 })) });
    }
    if (!(await db.programmePolicy.count({ where: { programmeId: programme.id } }))) {
      await db.programmePolicy.create({ data: { programmeId: programme.id, version: 1, data: DEFAULT_POLICY } });
    }
    if (pg.code === 'BTECH-CSE' && !(await db.rubricTemplate.count({ where: { programmeId: programme.id } }))) {
      for (const t of TEMPLATES) {
        await db.rubricTemplate.create({ data: { programmeId: programme.id, name: t.name, description: t.description, kind: t.kind, published: t.published, usedCount: t.usedCount,
          criteria: t.criteria.map(([name, marks, description]) => ({ name, marks, description })) } });
      }
    }

    const term = (await db.term.findFirst({ where: { programmeId: programme.id, name: pg.term } }))
      ?? (await db.term.create({ data: { programmeId: programme.id, name: pg.term, startsOn: new Date('2026-12-01'), endsOn: new Date('2027-04-30'), gradingDueOn: new Date('2027-04-15'), status: 'active' } }));

    const outcomes = await db.outcome.findMany({ where: { programmeId: programme.id, version: programme.outcomeVersion }, orderBy: { position: 'asc' } });
    const roster = students().filter((s) => (pg.sections as readonly string[]).includes(s.batch!));
    for (const s of roster) await member(idOf.get(s.name)!, 'student');

    for (const c of COURSES.filter((c) => c.programme === pg.code)) {
      const course = await db.course.upsert({
        where: { termId_code: { termId: term.id, code: c.code } },
        create: { termId: term.id, code: c.code, name: c.name, semester: pg.semester },
        update: { name: c.name },
      });
      const owner = idOf.get(c.owner)!;
      await db.courseStaff.upsert({ where: { courseId_userId: { courseId: course.id, userId: owner } }, create: { courseId: course.id, userId: owner, isOwner: true }, update: { isOwner: true } });
      await member(owner, 'faculty');

      for (const b of c.batches ?? pg.sections.filter((x) => x !== 'b4')) {
        const sec = await db.section.upsert({
          where: { courseId_name: { courseId: course.id, name: BATCHES[b].section } },
          create: { courseId: course.id, name: BATCHES[b].section, batch: BATCHES[b].batch }, update: { batch: BATCHES[b].batch },
        });
        const also = (ALSO_IN[b] ?? []).map((n) => idOf.get(n)).filter((x): x is string => !!x);
        await db.enrolment.createMany({ data: [...roster.filter((s) => s.batch === b).map((s) => idOf.get(s.name)!), ...also].map((userId) => ({ sectionId: sec.id, userId })), skipDuplicates: true });
      }

      const seedCos = c.code === 'CS4101' ? CAPSTONE_COS : c.code === 'GA401' ? GENAI_COS : c.code === 'CS3202' ? DBMS_COS : [];
      for (const [i, co] of seedCos.entries()) {
        const approved = c.code === 'CS4101' || c.code === 'GA401';
        const row = await db.courseOutcome.upsert({
          where: { courseId_code: { courseId: course.id, code: co.code } },
          create: { courseId: course.id, code: co.code, statement: co.statement, bloomLevel: co.bloom, position: i, proposedBy: owner,
            status: approved ? 'approved' : 'proposed', approvedBy: approved ? programme.adminId : null, approvedAt: approved ? new Date() : null },
          update: {},
        });
        if ('row' in co) {
          await db.coPo.createMany({ data: weightages(co.row as readonly number[]).flatMap((v: number, j: number) => (v ? [{ courseOutcomeId: row.id, outcomeId: outcomes[j].id, strength: v }] : [])), skipDuplicates: true });
        }
      }
    }
    console.log(`${pg.name}: ${roster.length} students, admin ${pg.admin}`);
  }
  console.log(`seeded ${people.length} people at ${INSTITUTION} (@${DOMAIN})`);
  await db.$disconnect();
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
