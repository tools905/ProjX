# 02 · Phase 1 Web Scope (client, Next.js)

The web app is the full-featured client for all roles. Look, screens and flows follow the approved prototype; the design-side screen IDs (`W-STU-…`, `W-FAC-…`, `W-ADM-…`) are mapped in [design/04-screen-inventory.md](../design/04-screen-inventory.md). It is responsive down to 360 px, but the native mobile app is the primary mobile experience for students and faculty.

## Screen inventory

### Shared
| # | Screen | Route | Features |
|---|---|---|---|
| W-00 | Sign in | `/login` | AUTH-01 |
| W-01 | Role switcher (header) | – | AUTH-02 |
| W-02 | Notification centre | `/notifications` | NOTIF-01 |
| W-03 | Profile & settings | `/settings` | – |

### Programme Admin
| # | Screen | Route | Features |
|---|---|---|---|
| W-A1 | Programme dashboard / progress grid | `/admin` | PROG-07 |
| W-A2 | POs & PSOs | `/admin/outcomes` | PROG-01 |
| W-A3 | Term, courses, sections, faculty | `/admin/terms/[id]` | PROG-02 |
| W-A4 | Roster import + validation report | `/admin/rosters/import` | PROG-03 |
| W-A5 | Course COs & CO-PO matrix (approve) | `/admin/courses/[id]/outcomes` | PROG-04 |
| W-A6 | Programme policies | `/admin/policies` | PROG-05 |
| W-A7 | Rubric templates | `/admin/rubric-templates` | PROG-06 |
| W-A8 | Integrity trends | `/admin/integrity` | PROG-07 |
| W-A9 | Reports (CO-PO, NAAC/NBA, audit) | `/admin/reports` | RPT-02,03,05 |
| W-A10 | People and roles (staff, invites) | `/admin/settings/people` | PROG-08 |
| W-A11 | Import wizard + recent imports (students, staff, teams) | `/admin/rosters` | PROG-03, PROG-09 |
| W-A12 | Students (add, edit, remove per section) | `/admin/students` | PROG-10 |
| W-A13 | Policies: languages, accessibility, data and privacy cards | `/admin/policies` | PROG-11 |
| W-A14 | Grievances inbox | `/admin/grievances` | GRV-02 |
| W-A15 | Privacy and data (data requests, consent, protections, access log) | `/admin/privacy` | PRIV-01..04 |

### Faculty (TA = same screens without Approve/Publish/Settings)
| # | Screen | Route | Features |
|---|---|---|---|
| W-F1 | My courses | `/courses` | ASMT-01 |
| W-F2 | Course overview (COs, CO-PO, roster, assessments) | `/courses/[id]` | ASMT-01, PROG-04 propose |
| W-F3 | Assessment builder wizard (3 steps: Basics, Rubric and outcomes, Viva and publish) | `/courses/[id]/assessments/new` | ASMT-02, RUB-01..03, VIVA-01 |
| W-F4 | Viva test mode | `.../viva-test` | VIVA-02 |
| W-F5 | Teams manager | `.../teams` | TEAM-01,02 |
| W-F6 | Submission tracker | `.../tracker` | SUB-07 |
| W-F7 | Grading queue | `.../grading` | GRADE-01,03 |
| W-F8 | Evidence card | `.../grading/[submissionId]` | GRADE-02, SCORE-* |
| W-F9 | Publish grades | `.../publish` | GRADE-04 |
| W-F10 | Appeals inbox | `.../appeals` | APL-02 |
| W-F11 | Calibration | `.../calibration` | SCORE-07 |
| W-F12 | Course reports & LMS export | `/courses/[id]/reports` | RPT-01,04 |
| W-F13 | Students (by batch) + student profile (private note, message, ask to resubmit, accommodations) | `/students`, `/students/[id]` | GRADE-07, ACC-01 |
| W-F14 | Submission tracker: automatic nudges toggle | `.../tracker` | SUB-07 |

### Student
| # | Screen | Route | Features |
|---|---|---|---|
| W-S1 | My assessments | `/me` | – |
| W-S2 | Assessment brief | `/me/a/[id]` | SUB-01 |
| W-S3 | Team | `/me/a/[id]/team` | TEAM-01 |
| W-S4 | Submit + module tagging | `/me/a/[id]/submit` | SUB-02,03 |
| W-S5 | Receipt & status, teammate claims | `/me/a/[id]/status` | SUB-04,05,06 |
| W-S6 | Viva check (language, voice/text-only, camera, mic, face match, consent), briefing, warm-up | `/me/a/[id]/viva/prep` | VIVA-04, VIVA-09, VIVA-10, VIVA-11, PRIV-01 |
| W-S7 | Viva room (split screen, captions, repeat, help, transcript, your work; coding question with editor and tests) | `/me/a/[id]/viva` | VIVA-05, VIVA-12, VIVA-13 |
| W-S8 | Viva review and submit, then complete | `/me/a/[id]/viva/done` | VIVA-06, VIVA-13 |
| W-S9 | Practice viva | `/me/practice` | VIVA-07 |
| W-S10 | Results & memo | `/me/a/[id]/results` | RES-01 |
| W-S11 | Appeals and grievances drawer (raise and track both) | header drawer, `/me/help` | APL-01,03, GRV-01, ACC-01 (request) |

## In / out of the web MVP

| In | Out (later) |
|---|---|
| All P0 features for every role | SAML SSO (go-live), ERP sync, LMS API push, smart multi-file import (Phase 2) |
| Keyboard-driven grading | SMS/WhatsApp |
| PDF/XLSX reports | Custom report builder |
| Light theme first (cream `#f5f3ec`, green action) with a dark theme toggle (`#0a0a0a`, lime `#bada55`), as in the prototype | Multi-language UI (English only; the **viva** itself is multi-language, VIVA-10) |
| Chrome/Edge/Safari/Firefox, last 2 versions | IE/legacy browsers |

## Web-specific requirements
- Server components for data-heavy pages, with TanStack Query for live status (polling or Supabase Realtime on the submission status and the grading queue).
- The viva room needs desktop Chrome/Edge/Safari with mic permission. An unsupported browser is blocked with guidance.
- The evidence card shows side-by-side similarity diffs and a document viewer (PDF.js) with highlighted evidence.
- Large CSV and file uploads are resumable.
