# ADR-004: Prisma ORM

**Status:** Accepted, 2 Dec 2026. Replaces the earlier Drizzle choice.

## Context
The API needs typed database access to Supabase Postgres, migrations and a seed script. The team asked for Prisma.

## Decision
Use **Prisma 6** (`prisma-client-js`) in `server/`:
- Schema: `server/prisma/schema.prisma`. Migrations: `server/prisma/migrations` (via `prisma migrate dev` / `deploy`).
- `DATABASE_URL` = Supabase pooled connection (pgbouncer, port 6543), `DIRECT_URL` = direct connection (port 5432), used for migrations.
- SQL that Prisma can't express goes in `server/sql/*.sql` and is applied with `pnpm db:sql` (`prisma db execute`): Supabase Auth hooks, grants, RLS.
- Everything DB-related lives in `server/`. Clients never import Prisma.

## Consequences
- Mature tooling, readable schema, good Supabase support through `directUrl`.
- RLS policies and Supabase functions live outside the Prisma schema, so they must be kept in `server/sql`.
- pg-boss uses its own schema (`pgboss`). Prisma ignores it.
