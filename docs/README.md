# ProjX Documentation

ProjX is an AI-native University Experiential Learning & Project Lifecycle OS. It runs student projects end to end: topic and mentor, progress tracking, integrity checks, a short AI viva, faculty-approved grading and NAAC/NBA accreditation reports. Faculty make every final decision; the platform does the checking and paperwork.

| Phase | Name | Scope |
|---|---|---|
| P1 | Assessment Studio | Weeks 11–13: submission, integrity checks, AI viva, draft scorecard, grading, appeals, reports |
| P2, P3 (future) | R&D Marketplace; Industry & Alumni | Not specified yet; planned after the Phase 1 pilot |

**Stack:** Turborepo monorepo — `client` (Next.js, Vercel), `apps/mobile` (Expo React Native), `server` (NestJS, Render), `server/src/worker` (NestJS + pg-boss; runs inside the API on Render free via `WORKER_IN_PROCESS=true`), `packages/shared` (types, zod), `packages/ui`, `server/src/db` (Prisma). Supabase Postgres + Storage, Google Gemini (3.5 Flash + 3.1 Pro cross-check), Gemini Live + LiveKit for the viva, Gmail API for email.

These docs plan **Phase 1 MVP only** (web + mobile). Phases 2 and 3 are noted for context and will be specified later.

## Folder map

| Folder | Contents |
|---|---|
| [documents/](documents/) | Source PDFs: concept note, Phase 1 proposal, user journeys |
| [prd/](prd/) | Product requirements by phase and platform |
| [architecture/](architecture/) | System design, data model, integrations |
| [design/](design/) | Design overview, design system, screens (design received: approved prototype in `design/source/`) |
| [planning/](planning/) | Phases, milestones, roadmap |
| [build/](build/) | Feature-by-feature build guides: [backend/](build/backend/) · [web/](build/web/) · [mobile/](build/mobile/) |
| [rules/](rules/) | AI agent rules, engineering conventions, business rules (BR-xx), RBAC |

## PRD index

- [00 Product overview](prd/00-product-overview.md)
- [01 Phase 1 – Assessment Studio](prd/01-phase1-assessment-studio.md)
- [02 Phase 1 – Web scope](prd/02-phase1-web-scope.md)
- [03 Phase 1 – Mobile scope](prd/03-phase1-mobile-scope.md)
- [04 Non-functional requirements](prd/04-non-functional-requirements.md)
- [05 Glossary](prd/05-glossary.md)

## Phase 1 milestones

M0 Foundation · M1 Programme setup · M2 Assessment builder & rubric · M3 Teams & submission · M4 Integrity engine · M5 AI viva · M6 Scorecard & grading queue · M7 Results, appeals, reports, notifications · M8 Hardening & pilot
