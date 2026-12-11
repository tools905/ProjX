import { PrismaClient } from '@prisma/client';
import { env } from '../env';
export const DB = Symbol('DB');
export type Db = PrismaClient;

/**
 * The API uses Supabase's session pooler (DIRECT_URL, port 5432): ~4x faster per
 * query than the transaction pooler for this project, which is in Seoul. Small
 * pool, because session mode caps clients on the free plan.
 */
function appUrl() {
  const u = new URL(env.DIRECT_URL);
  // Session pooler cap is 30 clients for everything (old + new instance during a deploy, local dev, scripts).
  // 5 here + pg-boss's 2 = 7 per instance, so a rolling deploy (2 instances) still leaves room. Override with DB_POOL.
  u.searchParams.set('connection_limit', String(Number(process.env.DB_POOL) || 5));
  u.searchParams.set('pool_timeout', '20');
  return u.toString();
}
export const dbProvider = { provide: DB, useFactory: (): Db => new PrismaClient({
  datasourceUrl: appUrl(),
  // Remote DB (Seoul): each round trip is ~200 ms, so give interactive transactions room.
  transactionOptions: { maxWait: 10_000, timeout: 30_000 },
}) };
