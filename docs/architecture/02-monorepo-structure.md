# 02 Monorepo Structure

Tooling: **pnpm workspaces + Turborepo**, TypeScript strict everywhere, Node 20 LTS.

```
projx/
├── server/                       # NestJS REST API (Render) + everything DB-related
│   ├── src/
│   │   ├── main.ts  app.module.ts  env.ts
│   │   ├── db/                   # Prisma schema, createDb(), migrate.ts, seed.ts, seed-data.ts
│   │   ├── common/               # db provider, errors, exception filter
│   │   ├── auth/                 # Supabase JWT guard, @Can(), @Public(), @CurrentUser()
│   │   ├── audit/                # audit interceptor
│   │   ├── me/  dev/  …          # one folder per module: programmes/ courses/ assessments/ teams/ submissions/ integrity/ vivas/ grading/ appeals/ reports/ notifications/
│   │   └── worker/               # pg-boss consumers + LiveKit viva agent (in-process on Render free, WORKER_IN_PROCESS=true)
│   ├── prisma/                  # generated migrations
│   ├── sql/                      # hand-written SQL: Supabase hooks, RLS, grants
│   └── prisma.config.ts
├── client/                       # Next.js App Router web app (Vercel)
│   ├── app/
│   │   ├── login/  outlook/      # sign-in, dev mailbox
│   │   └── (app)/admin|faculty|student/   # role sections inside the shared shell
│   ├── components/  lib/  middleware.ts
│   └── e2e/                      # Playwright
├── mobile/                       # Expo + expo-router (EAS), added after web M3
├── packages/
│   └── shared/                   # zod schemas, DTO types, enums, permission matrix, error codes
├── docs/
├── turbo.json  pnpm-workspace.yaml  package.json  tsconfig.base.json  .env.example
```

Decided 2 Dec 2026: top-level `server/` and `client/`. Everything DB-related lives in `server/`; only `packages/shared` is shared.

## Boundary rules
| Package | May import | Must not import |
|---|---|---|
| client, apps/mobile | shared, ui | db, worker internals |
| server | shared, db | worker |
| server/src/worker | shared, db | api |
| packages/shared | zod only | anything app-specific |
| server/src/db | prisma, shared | apps |

- **Render free tier has no background workers.** In the MVP, `server` boots the worker's pg-boss consumers in-process when `WORKER_IN_PROCESS=true` (it loads the worker bootstrap at startup; this is the only allowed api → worker link). On paid plans the flag is false and `server/src/worker` runs as its own Render service. See [05](05-background-jobs.md) and [09](09-infrastructure-deployment.md).
- Clients **never** write to Postgres directly. They use Supabase only for auth sessions and for signed-URL uploads that the API issues.
- Zod schemas in `shared` are the single contract. NestJS validates with a `ZodValidationPipe`, and clients reuse the same schemas for forms.
- The API client is generated from shared route definitions (`shared/routes.ts`) so web and mobile share typed fetchers (TanStack Query on both).

## Turbo pipeline
`build` depends on `^build`. `lint`, `typecheck` and `test` run in parallel. `db:generate` and `db:migrate` run from `server/src/db`. Remote cache is on Vercel.
