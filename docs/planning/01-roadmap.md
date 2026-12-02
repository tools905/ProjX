# 01 · Roadmap

## Scope

Phase 1 MVP — Assessment Studio (weeks 11–13 of the student project cycle). 7–8 working days from Day 0, then go-live work (SSO, LMS, security test, AI tuning) before pilot.

> Future phases (R&D Marketplace, Industry & Alumni) are out of scope for this plan and will be planned separately.

## Milestones

| ID | Milestone | Phase |
|---|---|---|
| M0 | Foundation (monorepo, auth, RBAC, DB, CI, design system) | 1 |
| M1 | Programme setup (POs/PSOs, term, courses, CSV rosters, policies) | 1 |
| M2 | Assessment builder & rubric (CO/PO mapping, templates, viva config) | 1 |
| M3 | Teams & submission (teams, module claims, upload/repo, receipt) | 1 |
| M4 | Integrity engine (batch/code/web similarity, citations, contribution) | 1 |
| M5 | AI viva (consent, mic check, warm-up, live voice, reconnect, transcript, practice) | 1 |
| M6 | Scorecard & grading queue (dual-model scoring, clips, lights, approve/bulk) | 1 |
| M7 | Results, appeals, reports, notifications (publish, memo, appeal, NAAC/NBA/CO-PO, LMS export, audit) | 1 |
| M8 | Hardening & pilot (perf, security, calibration, mobile beta) | 1 |

## Timeline (working days from Day 0)

```mermaid
gantt
  title ProjX delivery (Day 0 = design approval)
  dateFormat  X
  axisFormat  D%s
  section Phase 1
  M0 Foundation            :m0, 0, 1
  M1 Programme setup       :m1, after m0, 1
  M2 Assessment & rubric   :m2, after m1, 1
  M3 Teams & submission    :m3, after m2, 1
  M4 Integrity engine      :m4, 3, 2
  M5 AI viva               :m5, 3, 3
  M6 Scorecard & grading   :m6, 5, 2
  M7 Results & reports     :m7, 6, 1
  M8 Hardening (P1 done)   :milestone, m8, 8, 0
  section Go-live (P1)
  SSO, LMS, security, AI tuning :gl, 8, 10
```

## Dependency graph

```mermaid
flowchart LR
  M0-->M1-->M2-->M3
  M3-->M4
  M3-->M5
  M2-->M5
  M4-->M6
  M5-->M6
  M6-->M7-->M8
```

Critical path: M0 → M2 → M3 → M5 → M6 → M7. The AI viva (M5) is the highest-risk item and starts on Day 3 in parallel with M4.
