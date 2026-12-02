import { config } from 'dotenv';
import { join } from 'node:path';
import { z } from 'zod';
// server/.env.local first, then repo-root .env as a fallback.
config({ path: join(__dirname, '../.env.local') });
config({ path: join(__dirname, '../../.env') });

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_JWT_SECRET: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1),
  WORKER_IN_PROCESS: z.string().default('true').transform((v) => v === 'true'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  API_PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  DEV_OUTBOX_ENABLED: z.string().default('false').transform((v) => v === 'true'),
});
export const env = schema.parse(process.env);
