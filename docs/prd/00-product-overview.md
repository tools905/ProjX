# 00 · Product Overview

Sources: [Concept Note](../documents/), [Phase 1 Proposal](../documents/), [User Journeys](../documents/).

## Vision
An End-to-End Project Lifecycle & Authentic Assessment OS that plugs in alongside any university's LMS/ERP. Faculty make every final decision; the platform does the checking and the paperwork.

**This PRD set covers Phase 1 MVP: the Assessment Studio**, delivered as a Next.js web app and an Expo React Native mobile app.

## Problems Phase 1 solves

| Problem | Evidence | Phase 1 answer |
|---|---|---|
| Assessment integrity ("ChatGPT problem") | 90%+ of students use GenAI. Similarity tools can't catch AI writing. Faculty can't hold 1:1 vivas for hundreds of students. | 3-layer integrity engine plus a 5–8 min AI viva on the student's own work |
| Grading takes too long | Grading plus accreditation paperwork take 30–40% of faculty time | Draft scorecard with evidence; about 60 seconds to approve a clean case; bulk approve |
| Grading bias | Scores lack justification | Every score is tied to a rubric criterion with evidence and 15-sec proof clips. Transcript-only scoring removes accent bias. |
| Free-riders | 1–2 students do all the work | Module tagging, teammate confirm/dispute, Git authorship, 70/30 viva split, split scores |
| Accreditation bloat (NEP 2020/NAAC/NBA/NIRF) | Manual CO-PO spreadsheets | Rubric→CO→PO mapping, auto attainment reports, LMS export, audit log |

## Personas

| Persona | Who | Primary goal | Landing page | Platforms |
|---|---|---|---|---|
| Programme Admin | HoD, programme coordinator, IQAC/NBA coordinator | Set up the term, monitor progress, get accreditation reports | Programme dashboard | Web |
| Faculty | Course owner or project guide | Create assessments, review evidence, approve and publish grades | My courses | Web (full), Mobile (grading queue, approve) |
| Teaching Assistant | Assists faculty | Prepare reviews | My courses (reduced) | Web, Mobile (read and review, no approve/publish) |
| Student | Enrolled learner, solo or in a team | Know expectations, submit with proof, defend in the viva, understand the grade | My assessments | Web and Mobile (full) |
| Institution Admin | IT/registrar | SSO, integrations, data retention | Institution settings | Web |

One person can hold several roles and switch between them from the header.

## Goals & success metrics (pilot)

| Goal | Metric | Target |
|---|---|---|
| Faster grading | Median faculty time per clean case | ≤ 60 s |
| | Faculty grading + paperwork time saved | 75–80% |
| Trustworthy AI scoring | Flash vs Pro agreement within 1 point per criterion | ≥ 85% of criteria |
| | AI vs faculty calibration agreement within 1 point | ≥ 80% |
| | Share of AI scores edited by faculty | Tracked; falling over time |
| Viva reliability | Vivas completed without a hard failure | ≥ 97% |
| | Reconnect success after a network drop | ≥ 95% |
| Student experience | Viva completion before the deadline | ≥ 95% |
| | Appeal rate | < 5% |
| Throughput | Weekend batch of 150 submissions processed (integrity + viva scoring) | < 2 h after the last viva |
| Accreditation | Time to produce a course CO attainment report | < 1 min |

## Non-goals (Phase 1)
- Topic ideation, mentor matching, work diary (Phase 2)
- Industry problems, triad mentorship, hiring pipeline (Phase 3)
- SMS/WhatsApp notifications (later release)
- Replacing the LMS/ERP. ProjX exports to it.
- Autonomous grading. No grade reaches a student without faculty approval.
- Proctoring with camera or lockdown browser
- Admin features on mobile

## Phase 1 at a glance

```
Admin: set up programme → Faculty: create assessment → Student: submit
→ Platform: integrity checks → Student: AI viva → Platform: draft scorecard
→ Faculty: review, approve → Platform: publish, LMS export, NAAC/NBA reports
                       ↑ appeal loops back to faculty
```

Delivery milestones: M0 Foundation · M1 Programme setup · M2 Assessment builder & rubric · M3 Teams & submission · M4 Integrity engine · M5 AI viva · M6 Scorecard & grading queue · M7 Results, appeals, reports, notifications · M8 Hardening & pilot. Phase 1 is planned at 7–8 days after design approval.

## Future phases
Phase 2 (R&D Marketplace) and Phase 3 (Industry & Alumni) will be specified after the Phase 1 pilot.
