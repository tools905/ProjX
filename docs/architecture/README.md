# ProjX Architecture

Architecture for the ProjX **Phase 1 MVP** (Assessment Studio). Later phases are out of scope except for a short extensibility note in [01](01-system-overview.md#extensibility).

| Doc | Covers |
|---|---|
| [01-system-overview.md](01-system-overview.md) | Context, containers, request flows |
| [02-monorepo-structure.md](02-monorepo-structure.md) | Turborepo layout and package boundaries |
| [03-data-model.md](03-data-model.md) | Entities, ERD, RLS, audit log |
| [04-api-design.md](04-api-design.md) | REST modules, guards, errors, versioning |
| [05-background-jobs.md](05-background-jobs.md) | pg-boss queues, retries, scheduling |
| [06-ai-viva-architecture.md](06-ai-viva-architecture.md) | LiveKit + Gemini Live viva |
| [07-ai-grading-and-integrity.md](07-ai-grading-and-integrity.md) | Similarity, citations, dual-model scoring |
| [08-auth-security.md](08-auth-security.md) | Roles, RLS, encryption, receipts, DPDP |
| [09-infrastructure-deployment.md](09-infrastructure-deployment.md) | Environments, CI/CD, free tiers |
| [10-observability-and-scale.md](10-observability-and-scale.md) | Logging, Sentry, path to 500k |
| [11-adr/](11-adr/) | Architecture decision records |

## Stack at a glance
- **Web**: Next.js (App Router) on Vercel
- **Mobile**: Expo React Native (expo-router, EAS). Students get every feature; faculty get a light version. Admin is web only.
- **API**: NestJS on Render
- **Worker**: a standalone NestJS app that consumes **pg-boss** queues (no Redis)
- **Data**: Supabase Postgres (Prisma ORM), Supabase Storage, Supabase Auth (Google/Microsoft; university SSO at go-live)
- **AI**: Gemini 3.5 Flash and Gemini 3.1 Pro cross-check each other's grading (on transcript text only). The viva runs on Gemini Live API and LiveKit.
- **Integrations**: Gmail API, Crossref/OpenAlex, GitHub API, LMS export (CSV first)

## Milestones referenced
M0 Foundation · M1 Programme setup · M2 Assessment & rubric · M3 Teams & submission · M4 Integrity · M5 AI viva · M6 Scorecard & grading · M7 Results/appeals/reports/notifications · M8 Hardening & pilot
