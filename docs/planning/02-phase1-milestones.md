# 02 · Phase 1 milestones (Assessment Studio)

Day mapping assumes 7–8 working days; two engineers in parallel (web/api + mobile/AI) from M3 onward. "Web" = Next.js, "Mobile" = Expo. Admin is web-only; mobile = students full, faculty light (queue + approve).

---

## M0 · Foundation — Day 1
**Goal:** a deployable skeleton every later milestone plugs into.

| In | Out (later) |
|---|---|
| Turborepo (client, mobile, api, worker; packages/shared, ui, db) | University SAML SSO (go-live) |
| Supabase Postgres + Prisma migrations, Storage buckets | ERP sync |
| F-AUTH-01 university SSO (Google/Microsoft via Supabase Auth) + email one-time code, JWT to NestJS | |
| F-AUTH-02 RBAC guard + role switcher (Admin, Faculty, TA, Student, Institution Admin) · F-AUTH-04 encryption & sessions | |
| pg-boss worker with retry/backoff, health endpoint | |
| F-AUTH-03 Audit log table + interceptor | |
| CI (lint, typecheck, test), preview deploys Vercel/Render, EAS dev build | |
| Design tokens + base components in packages/ui | |

**Web:** login, role switcher, empty landing pages per role. **Mobile:** login, role-aware tab shell.
**Exit:** user logs in on web and mobile, sees role landing; API rejects wrong role; CI green; audit row written per mutation.

## M1 · Programme setup — Day 2 (morning)
**Goal:** Admin can stand up a term.

In: F-PROG-01 programme, POs/PSOs · F-PROG-02 term calendar, courses, sections, assign faculty/TA · F-PROG-03 CSV roster import with validation report · F-PROG-04 COs + CO-PO correlation matrix (enter or approve faculty proposal) · F-PROG-05 programme policies (similarity thresholds, viva defaults, late & appeal windows, student visibility) · F-PROG-06 rubric template library · F-PROG-07 programme dashboard / progress grid · F-PROG-08 people and roles (invite, resend, revoke, deactivate, remove) · F-PROG-09 four-step import wizard for students, staff and teams + recent imports with undo · F-PROG-10 add/edit/remove students per section · F-PROG-11 languages, accessibility and privacy policy cards (retention values feed F-PRIV-04).
Out: ERP roster sync, multi-programme institution console, smart multi-file import (Phase 2).
**Web:** all screens (Programme dashboard skeleton). **Mobile:** none.
**Exit:** 150-row CSV imports with row-level errors shown; CO-PO matrix saved; policies drive defaults in M2.

## M2 · Assessment builder & rubric — Day 2 (afternoon) – Day 3
**Goal:** Faculty create and publish an assessment.

In: F-ASMT-01 My courses + course CO view · F-ASMT-02 guided 3-step builder (type, deadlines, individual/team, late policy, deliverables, starter-code/template exclusion upload, publish + "Assessment published" notification) · F-ASMT-03 clone assessment · F-RUB-01 rubric builder, each criterion → CO and PO · F-RUB-02 auto-suggested weighted matrix (Gemini) · F-RUB-03 rubric templates · F-VIVA-01 viva config (length 5/6/8 min, questions 4/6/8, focus, languages read-only, camera + face match on/off) · F-VIVA-02 viva test mode on sample file.
Out: rubric versioning after publish (locked instead).
**Web:** full builder. **Mobile:** student "My assessments" list + brief (read-only); faculty course list.
**Exit:** published assessment visible to enrolled students on both clients; rubric weights total 100.

## M3 · Teams & submission — Day 3–4
**Goal:** students submit once with proof.

In: F-TEAM-01 form/join team, invites; faculty create/import teams · F-TEAM-02 lock teams (manual or at lock date) · F-SUB-01 assessment brief · F-SUB-02 file upload (resumable, Supabase Storage) or Git repo link (GitHub API) · F-SUB-03 module/section ownership tags · F-SUB-04 teammate confirm/dispute claims · F-SUB-05 receipt (timestamp + SHA-256) + email · F-SUB-06 processing status · F-SUB-07 submission tracker + automatic nudges with an on/off toggle (48h deadline, 24h viva, processing failed; BR-50). F-TEAM-01 includes accept/decline invite and leave team.
Out: GitLab, document revision history from Google Docs.
**Web:** all. **Mobile (student):** team, upload (files from device/cloud), claims, receipt, status. **Mobile (faculty):** tracker read-only.
**Exit:** upload → receipt in <5 s; dispute notifies teammate + faculty; late flag per policy.

## M4 · Integrity engine — Day 4–5 (parallel with M5)
**Goal:** every submission gets integrity signals in the background.

In: F-INT-01 text extraction (PDF/DOCX/PPTX/XLSX/code) · F-INT-02 intra-batch similarity (shingling/MinHash) excluding starter files · F-INT-03 code similarity (token-normalised) · F-INT-04 web similarity (Gemini grounding search on sampled passages) · F-INT-05 citation verification via Crossref/OpenAlex · F-INT-06 contribution signals from Git commits per claimed module · F-INT-07 traffic lights per policy (BR-13) · viva unlock on completion (F-VIVA-03, built in M5).
Out: commercial plagiarism DB, AI-text detector score (not reliable; viva is the control).
**Clients:** status only. **Exit:** 150 submissions processed by worker in <30 min; fake citation flagged in fixtures.

## M5 · AI viva — Day 4–6
**Goal:** a reliable 5–8 min voice viva on the student's own work.

In: F-VIVA-03 viva unlock + examiner dossier (submission chunks, owned modules, rubric, integrity findings) · F-VIVA-04 consent + mic check + unscored warm-up · F-VIVA-05 LiveKit room + Gemini Live agent, 70% owned module / 30% cohesion, split-screen own work, reconnect per BR-20 (hold ≤ 3 min, > 2 drops = Interrupted), live transcript stored, audio stored for clips only · F-VIVA-06 completion screen (no scores) · F-VIVA-07 practice viva (scoring off, calm voice, 1 per student, BR-21) · F-VIVA-08 retake grant (BR-22) + failure notification · 24h reminder (F-SUB-07/F-NOTIF-03) · F-VIVA-09 identity check (face match, BR-40) · F-VIVA-10 multi-language viva with English translation (BR-42) · F-VIVA-11 text-only viva with extra time (BR-43) · F-VIVA-12 coding question with sandboxed tests (BR-44) · F-VIVA-13 captions, repeat, help (pauses timer), leave/rejoin, review and submit · F-ACC-01 accommodations record · F-PRIV-01 consent capture (BR-41).
**Web + Mobile (student):** full viva; mobile uses LiveKit RN SDK, background-audio and permission handling.
**Exit:** 10 consecutive test vivas complete; network drop of 20 s resumes; transcript and audio saved.

## M6 · Scorecard & grading queue — Day 6–7
**Goal:** faculty approve a clean case in ~60 s.

In: F-SCORE-01 transcript-only scoring (no audio to scorer, BR-23) · F-SCORE-02 dual-model cross-check with evidence per criterion (Gemini Flash + Pro; > 1 point diff on any rubric criterion → red, else mean, BR-24) · F-SCORE-03 authorship confidence % + two-part light (BR-26) · F-SCORE-04 15-second proof clips · F-SCORE-05 team split scores · F-SCORE-06 draft feedback memo · F-SCORE-07 calibration screen (3–5 samples) · F-GRADE-01 queue sorted red→amber→green · F-GRADE-02 evidence card: edit, approve · F-GRADE-03 bulk approve green (BR-29) · F-GRADE-04 publish grades · F-GRADE-05 TA view without approve · F-GRADE-06 overdue grading · F-GRADE-07 student profile (private note, message, ask to resubmit) · red-case Approve gated on watching a flagged clip (BR-39).
**Web:** full. **Mobile (faculty light):** queue, evidence card, clips, approve/bulk approve; no score editing beyond overall adjust + memo.
**Exit:** scorecard ready ≤5 min after viva; reviewer sees why each score was given.

## M7 · Results, appeals, reports, notifications — Day 7
In: F-RES-01 student results view (scores + memo) · F-APL-01 raise appeal within window (BR-32: 7 days) · F-APL-02 faculty answer, viva retake · F-APL-03 appeal status tracking · F-RPT-01 course CO attainment · F-RPT-02 programme CO-PO attainment · F-RPT-03 NAAC/NBA export pack · F-RPT-04 LMS grade export (CSV) · F-RPT-05 audit log export · F-NOTIF-01 notification centre + all events in the Journeys doc, Expo push (P1) · F-NOTIF-02 Gmail API email, red-case daily digest · F-NOTIF-03 pg-boss scheduler · F-GRV-01/02 grievances (student drawer, admin inbox) · F-PRIV-02 DPDP data requests with due dates · F-PRIV-03 access log + privacy report · F-PRIV-04 retention cleanup and always-on protections panel.
**Mobile:** student results, appeals and grievances sheet; push. **Exit:** end-to-end cycle passes on dummy data; reports open in Excel/PDF.

## M8 · Hardening & pilot — Day 8 (+ go-live track)
Day 8: E2E suite, load test 150 concurrent submissions, accessibility pass, bug bash, demo.
Go-live track (after Day 8, before pilot): university SSO (SAML/OIDC), LMS integration, security test, AI tuning on 20–30 sample submissions, paid plans, TestFlight/Play internal track.
**Exit:** Phase 1 complete sign-off; pilot readiness checklist in [08](06-release-plan.md).
