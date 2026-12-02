import { config } from 'dotenv';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import { DOMAIN, INSTITUTION, STAFF, emailOf, students } from './seed-data';
config({ path: join(__dirname, '../../.env.local') });
config({ path: join(__dirname, '../../../.env') });

/** Idempotent seed: Supabase auth users + ProjX users and memberships. */
async function main() {
  const db = new PrismaClient();
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

  const inst = (await db.institution.findFirst({ where: { name: INSTITUTION } }))
    ?? (await db.institution.create({ data: { name: INSTITUTION, domainAllowlist: [DOMAIN] } }));

  const existing = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    data.users.forEach((u) => u.email && existing.set(u.email.toLowerCase(), u.id));
    if (data.users.length < 1000) break;
  }

  const people = [...STAFF, ...students()];
  for (const p of people) {
    const email = emailOf(p);
    let id = existing.get(email);
    if (!id) {
      const { data, error } = await sb.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name: p.name } });
      if (error) throw new Error(`${email}: ${error.message}`);
      id = data.user.id;
    }
    await db.user.upsert({
      where: { id },
      create: { id, institutionId: inst.id, email, name: p.name, rollNo: p.roll ?? null, activeRole: p.roles[0] },
      update: { name: p.name, rollNo: p.roll ?? null },
    });
    for (const role of p.roles) {
      await db.membership.upsert({
        where: { userId_role_scopeType_scopeId: { userId: id, role, scopeType: 'institution', scopeId: inst.id } },
        create: { userId: id, role, scopeType: 'institution', scopeId: inst.id },
        update: {},
      });
    }
  }
  console.log(`seeded ${people.length} people (${STAFF.length} staff) at ${INSTITUTION}`);
  console.log(`Try: vikram.nair@ (admin), r.menon@ (faculty+admin), divya.menon@ (faculty), diya.malhotra@ (student)  @${DOMAIN}`);
  await db.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
