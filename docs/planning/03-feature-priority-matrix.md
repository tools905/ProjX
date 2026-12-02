# 03 · Feature priority matrix (Phase 1)

**M** = Must (MVP fails without it) · **S** = Should (in Phase 1 if time allows, else go-live track) · **C** = Could (cut first) · **W** = Won't in Phase 1.
Build order = milestone order; within a milestone, Musts first.

| ID | Feature | MoSCoW | Milestone | Web | Mobile |
|---|---|---|---|---|---|
| — | Platform: monorepo, DB, worker, CI, design system (no PRD ID) | M | M0 | ✓ | ✓ |
| F-AUTH-01 | Sign-in (university SSO + email one-time code; SAML/OIDC is go-live) | M | M0 | ✓ | ✓ |
| F-AUTH-02 | Roles & role switcher | M | M0 | ✓ | ✓ |
| F-AUTH-03 | Audit trail | M | M0 | ✓ | ✓ |
| F-AUTH-04 | Encryption & sessions | M | M0 | ✓ | ✓ |
| F-PROG-01 | Programme & outcomes (POs/PSOs) | M | M1 | ✓ | – |
| F-PROG-02 | Term, courses, sections, faculty/TA assignment | M | M1 | ✓ | – |
| F-PROG-03 | Roster import (CSV + validation) | M | M1 | ✓ | – |
| F-PROG-04 | COs & CO-PO matrix | M | M1 | ✓ | – |
| F-PROG-05 | Programme policies | M | M1 | ✓ | – |
| F-PROG-06 | Rubric templates | S | M1 | ✓ | – |
| F-PROG-07 | Programme dashboard / progress grid (+ integrity trends, P1) | M | M1 | ✓ | view |
| F-PROG-08 | People and roles (staff invites) | M | M1 | ✓ | – |
| F-PROG-09 | Import wizard + import history (students, staff, teams; undo) | M | M1 | ✓ | – |
| F-PROG-10 | Section roster management (add/edit/remove students) | M | M1 | ✓ | – |
| F-PROG-11 | Languages, accessibility and privacy policies | M | M1 | ✓ | – |
| F-ASMT-01 | My courses & course view | M | M2 | ✓ | view |
| F-ASMT-02 | Assessment builder (incl. starter-file exclusion, publish) | M | M2 | ✓ | – |
| F-ASMT-03 | Clone assessment | S | M2 | ✓ | – |
| F-RUB-01 | Rubric builder with CO/PO mapping | M | M2 | ✓ | view |
| F-RUB-02 | Auto-suggested weighted matrix | C | M2 | ✓ | – |
| F-RUB-03 | Rubric templates (pick) | S | M2 | ✓ | – |
| F-VIVA-01 | Viva configuration | M | M2 | ✓ | – |
| F-VIVA-02 | Viva test mode | S | M2 | ✓ | – |
| F-TEAM-01/02 | Team formation, lock teams | M | M3 | ✓ | ✓ |
| F-SUB-01 | Assessment brief | M | M3 | ✓ | ✓ |
| F-SUB-02 | Upload (files, Git repo link) | M | M3 | ✓ | ✓ |
| F-SUB-03/04 | Module tagging, confirm/dispute | M | M3 | ✓ | ✓ |
| F-SUB-05/06 | Receipt + processing status | M | M3 | ✓ | ✓ |
| F-SUB-07 | Submission tracker + auto nudges | M (web) / S (mobile) | M3 | ✓ | view |
| F-INT-01 | Text extraction | M | M4 | – | – |
| F-INT-02 | Intra-batch similarity | M | M4 | – | – |
| F-INT-03 | Code similarity | M | M4 | – | – |
| F-INT-04 | Web similarity (indicative) | S | M4 | – | – |
| F-INT-05 | Citation verification | M | M4 | – | – |
| F-INT-06 | Git authorship | M (repos) | M4 | – | – |
| F-INT-07 | Traffic lights | M | M4 | ✓ | ✓ |
| F-VIVA-03 | Viva unlock + examiner dossier | M | M5 | ✓ | ✓ |
| F-VIVA-04 | Pre-viva: consent, mic check, warm-up | M | M5 | ✓ | ✓ |
| F-VIVA-05 | Live viva room (70/30, split screen, reconnect per BR-20, transcript) | M | M5 | ✓ | ✓ (tabbed) |
| F-VIVA-06 | Completion | M | M5 | ✓ | ✓ |
| F-VIVA-07 | Practice viva | S | M5 | ✓ | ✓ |
| F-VIVA-08 | Retake | M | M5 | ✓ | ✓ |
| F-VIVA-09 | Identity check (face match) | M | M5 | ✓ | ✓ |
| F-VIVA-10 | Multi-language viva + English translation | M | M5 | ✓ | ✓ |
| F-VIVA-11 | Text-only viva | M | M5 | ✓ | ✓ |
| F-VIVA-12 | Coding question in the viva | S | M5 | ✓ | notice (laptop) |
| F-VIVA-13 | Viva controls, review and submit | M | M5 | ✓ | ✓ |
| F-ACC-01 | Viva accommodations (text-only, extra time) | M | M5 | ✓ | – |
| F-PRIV-01 | Consent capture and overview | M | M5 | ✓ | ✓ |
| F-SCORE-01/02 | Transcript scoring + dual-model cross-check | M | M6 | – | – |
| F-SCORE-03 | Oral Authorship Confidence % | M | M6 | ✓ | ✓ |
| F-SCORE-04 | 15-s proof clips | M | M6 | ✓ | ✓ |
| F-SCORE-05 | Team split scores | M | M6 | ✓ | ✓ |
| F-SCORE-06 | Draft feedback memo | M | M6 | ✓ | ✓ |
| F-SCORE-07 | Faculty calibration | C | M6 | ✓ | – |
| F-GRADE-01..03 | Queue, evidence card, bulk approve | M | M6 | ✓ | ✓ (light) |
| F-GRADE-04 | Publish grades | M | M7 | ✓ | confirm |
| F-GRADE-05 | TA mode | M | M6 | ✓ | – |
| F-GRADE-06 | Overdue grading | S | M6 | ✓ | – |
| F-GRADE-07 | Student profile for faculty (notes, message, resubmit) | S | M6 | ✓ | – |
| F-RES-01 | Results view | M | M7 | ✓ | ✓ |
| F-APL-01..03 | Raise, resolve, track appeals | M | M7 | ✓ | ✓ |
| F-RPT-01/02 | Course CO / programme CO-PO attainment | M | M7 | ✓ | – |
| F-RPT-03 | NAAC/NBA export pack | S | M7 | ✓ | – |
| F-RPT-04 | LMS grade export (CSV) | M | M7 | ✓ | – |
| F-RPT-05 | Audit log export | M | M7 | ✓ | – |
| F-NOTIF-01/02 | In-app + email | M | M7 | ✓ | ✓ |
| F-NOTIF-01 (push) | Expo push | S | M7 | – | ✓ |
| F-NOTIF-03 | Scheduler | M | M7 | – | – |
| F-GRV-01 | Raise and track grievance | M | M7 | ✓ | ✓ |
| F-GRV-02 | Grievance inbox (admin) | M | M7 | ✓ | – |
| F-PRIV-02 | DPDP data requests (export, correction, deletion) | M | M7 | ✓ | – |
| F-PRIV-03 | Access log + privacy report | M | M7 | ✓ | – |
| F-PRIV-04 | Retention cleanup + always-on protections | M | M7 | ✓ | – |
| — | Smart multi-file import | W | Phase 2 | | |
| — | ERP roster sync, live LMS API, university SSO | S | Go-live | ✓ | – |
| — | SMS/WhatsApp | W | – | | |

**Cut order if Phase 1 runs late:** F-RUB-02 → F-SCORE-07 → F-INT-04 → F-ASMT-03 → F-RPT-03 → F-GRADE-07 → F-VIVA-12 → F-GRADE-06 (each moves to the go-live track).
