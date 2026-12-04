# 01 System Overview

## Principles
1. **Faculty decide, platform drafts.** No grade reaches a student until faculty publish it.
2. **Evidence over opinion.** Every AI score carries a rubric reference, a transcript quote and a proof clip.
3. **Async by default.** Any task that takes more than about 2s runs in the worker.
4. **One API, two clients.** Web and mobile share `packages/shared` contracts and use the same REST API.
5. **Free tier for the MVP, nothing that blocks scaling.** Every component has a known paid upgrade path.

## C1: System context
```mermaid
flowchart LR
  Student((Student)) -->|web / mobile| ProjX
  Faculty((Faculty / TA)) -->|web / mobile light| ProjX
  Admin((Programme Admin)) -->|web| ProjX
  InstAdmin((Institution Admin)) -->|web| ProjX
  ProjX[ProjX Platform]
  ProjX --> Gemini[Google Gemini API]
  ProjX --> GLive[Gemini Live API]
  ProjX --> LiveKit[LiveKit Cloud]
  ProjX --> Gmail[Gmail API]
  ProjX --> IdP[Google / Microsoft / Univ SSO]
  ProjX --> Crossref[Crossref + OpenAlex]
  ProjX --> GitHub[GitHub / GitLab API]
  ProjX --> LMS[LMS / ERP]
```

## C2: Containers
```mermaid
flowchart TB
  subgraph Clients
    W[client<br/>Next.js on Vercel]
    M[apps/mobile<br/>Expo RN]
  end
  subgraph Render
    A[server<br/>NestJS REST]
    WK[server/src/worker<br/>NestJS + pg-boss]
    VA[viva-agent<br/>LiveKit Agent process]
  end
  subgraph Supabase
    PG[(Postgres<br/>app schema + pgboss schema)]
    ST[(Storage<br/>submissions, audio, reports)]
    AU[Auth]
  end
  W -->|JWT| A
  M -->|JWT| A
  W --> AU
  M --> AU
  A --> PG
  A -->|enqueue| PG
  WK -->|poll / LISTEN| PG
  WK --> ST
  A -->|signed URLs| ST
  A -->|room token| LK[LiveKit Cloud]
  M <-->|WebRTC| LK
  W <-->|WebRTC| LK
  VA <--> LK
  VA <--> GL[Gemini Live]
  VA -->|transcript, audio| ST
  WK --> GM[Gemini Flash / Pro]
  WK --> GMAIL[Gmail API]
  WK --> CR[Crossref / OpenAlex]
  WK --> GH[GitHub API]
```
`viva-agent` runs as a second entrypoint of `server/src/worker` (`pnpm start:agent`). For the MVP it shares the same Render service (see [06](06-ai-viva-architecture.md)).

## C3: API modules
`auth`, `users`, `institutions`, `programmes` (POs/PSOs), `terms`, `courses` (COs, CO-PO matrix, sections, rosters), `policies`, `rubrics` (+ templates), `assessments`, `teams`, `submissions` (+ module claims, receipts), `integrity`, `vivas`, `scorecards`, `grading`, `results`, `appeals`, `reports`, `notifications`, `audit`, `files`. Each one is a NestJS module with a controller, a service and a repository (Prisma).

## Core flow: one assessment cycle
```mermaid
sequenceDiagram
  participant F as Faculty
  participant S as Student
  participant API
  participant Q as pg-boss
  participant WK as Worker
  F->>API: publish assessment
  API->>Q: notify.assessment_published
  S->>API: upload files + module claims
  API->>S: receipt (sha256, timestamp)
  API->>Q: integrity.run(submission)
  WK->>WK: similarity, code, web, citations
  WK->>API: status=checked, viva unlocked
  WK->>Q: notify.viva_unlocked
  S->>API: viva session (LiveKit)
  Note over S,WK: see doc 06
  WK->>WK: viva.score (Flash + Pro)
  WK->>API: draft scorecard
  F->>API: review / approve / bulk approve
  F->>API: publish grades
  API->>Q: notify.grades_published, lms.export
  S->>API: appeal (within window)
```

## Submission state machine
```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> submitted: upload + confirm
  submitted --> processing: integrity enqueued
  processing --> processing_failed
  processing_failed --> processing: retry
  processing --> viva_ready
  viva_ready --> viva_in_progress
  viva_in_progress --> viva_interrupted: hold > 3 min or > 2 drops (BR-20)
  viva_interrupted --> viva_ready: faculty grants retake (BR-22)
  viva_in_progress --> viva_done
  viva_done --> scoring
  scoring --> draft_scored
  draft_scored --> approved: faculty
  approved --> published
  published --> appealed
  appealed --> approved: faculty decision
  appealed --> viva_ready: retake granted
```

## Extensibility
This architecture covers the Phase 1 MVP only. Later phases are expected to add new NestJS modules and new tables that reuse users, roles, courses, rubrics, storage and the job queue. They should not make breaking changes to the Phase 1 schema.
