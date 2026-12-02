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
  u.searchParams.set('connection_limit', '8'); // + pg-boss's 4 stays under the session pooler's client cap
  u.searchParams.set('pool_timeout', '20');
  return u.toString();
}
export const dbProvider = { provide: DB, useFactory: (): Db => new PrismaClient({
  datasourceUrl: appUrl(),
  // Remote DB (Seoul): each round trip is ~200 ms, so give interactive transactions room.
  transactionOptions: { maxWait: 10_000, timeout: 30_000 },
}) };
