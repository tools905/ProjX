/**
 * F-VIVA-05 (decision 9 Dec 2026): turn the AI viva on for every published or closed assessment that has it off, with
 * the default settings, so students who already submitted also get a viva. Idempotent: an assessment with the viva on
 * is left as it is. Each change is audit-logged (action VIVA_ENABLED_BULK).
 *
 *   pnpm --filter @projx/server viva:enable-all            # dry run: lists what would change
 *   pnpm --filter @projx/server viva:enable-all --apply    # makes the change
 *
 * Sessions for students who already submitted are created and opened by the viva tick (every 10 min) or as soon as a
 * student opens the assessment; their window starts when the viva opens.
 */
import { PrismaClient } from '@prisma/client';
import { DEFAULT_VIVA, type VivaConfig } from '@projx/shared';

const apply = process.argv.includes('--apply');
const db = new PrismaClient();

async function main() {
  const all = await db.assessment.findMany({ where: { status: { in: ['published', 'closed'] } }, select: { id: true, title: true, viva: true, status: true } });
  const off = all.filter((a) => !(a.viva as Partial<VivaConfig> | null)?.enabled);
  console.log(`${all.length} published/closed assessments, ${off.length} with the viva off.${apply ? '' : ' Dry run: add --apply to change them.'}`);
  for (const a of off) {
    const before = (a.viva ?? {}) as Partial<VivaConfig>;
    const after: VivaConfig = { ...DEFAULT_VIVA, ...before, enabled: true };
    console.log(`  ${apply ? 'enabled' : 'would enable'}: ${a.title} (${a.status})`);
    if (!apply) continue;
    await db.$transaction([
      db.assessment.update({ where: { id: a.id }, data: { viva: after } }),
      db.auditLog.create({ data: { action: 'VIVA_ENABLED_BULK', entityType: 'assessment', entityId: a.id, statusCode: '200', after: { before, after } as object } }),
    ]);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
