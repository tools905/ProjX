# M1 Programme setup: execution plan (agreed 2 Dec 2026)

Scope: **all M1 features (F-PROG-01 to F-PROG-11)**, web + server. Screens follow the prototype (`#admin-*`, `#faculty-home` routes in `docs/design/source/projx-prototype.html`).

## Decisions (Q&A with Ananya)

| Topic | Decision |
|---|---|
| Background jobs | Set up **pg-boss now**. It runs inside the API process (`WORKER_IN_PROCESS=true`), and a separate worker entrypoint exists for later |
| Import files | `.csv` and `.xlsx`, up to 10 MB (BR-49) |
| Accounts on import | The admin decides in the wizard with one toggle: **"Create accounts and send invite emails"**. On: Supabase accounts are created and invite emails go to the outbox. Off: roster only; the admin can send invites later |
| Programmes | **One programme per admin.** Seed: Dr. Vikram Nair → B.Tech CSE, Prof. R. Menon → M.Tech AI (he also teaches in both) |
| Seed | Prototype data: term Jul–Nov 2026; courses CS4101 Capstone, CS3202 DBMS, CS3101 OS, CS4305 ML, AI5102 Applied ML; sections CSE Sec A, CSE Sec B, M.Tech AI; prototype PO/PSO list; faculty assigned as in the prototype |
| Thresholds | Prototype values: similarity amber > 20 / red > 30, authorship amber < 80 / red < 65 (BR-13) |
| Staff invites | The invite creates the account (status `invited`) and emails a link to `/login`. First sign-in makes the account active. Invites expire after 7 days (BR-48) |
| CO approval | Faculty propose COs and the CO-PO matrix; the admin approves (and can edit directly). Faculty can't approve their own |
| Progress grid | Built on real tables. Submission, viva and grade columns show zeros until M3–M7 |
| Rubric templates | As in the prototype: name, kind (capstone / code / report), criteria with marks totalling 10 and a level description each. CO mapping happens in M2 |
| Remove student | Soft remove (`enrolments.status = removed`). The student loses access; history is kept and audited |

## Build order (each one end to end, then Playwright, then commit)

| # | Feature | Server | Web | Playwright check |
|---|---|---|---|---|
| 1.1 | Data model + seed | Prisma: programmes, outcomes, terms, courses, sections, course_staff, enrolments, course_outcomes, co_po, programme_policies (versioned), rubric_templates, staff_invites, imports, import_rows; `memberships` scoped to programme/course | — | API returns seeded programme for Vikram |
| 1.2 | pg-boss | Boss in API, `GET /v1/jobs/:id`, job wrapper, retries | `useJob` hook | Test job completes |
| 1.3 | Programme + outcomes (F-PROG-01) | `GET/PUT /v1/programmes/mine/outcomes`, version lock | `/admin/outcomes` editor, paste from sheet | Admin adds PSO3, reloads, sees it |
| 1.4 | Term, courses, sections, staff (F-PROG-02) | CRUD + staff assignment | Settings → Term setup | Admin adds course + section, assigns Prof. K. Rao |
| 1.5 | Imports (F-PROG-03, 09) | Upload → `import.validate` → rows → `import.commit` → `import.undo`; students/staff/teams; invite toggle | `/admin/rosters` 4-step wizard + recent imports, Fix rows, Undo | CSV with 3 bad rows → see exactly 3 → fix → commit → undo |
| 1.6 | Section roster CRUD (F-PROG-10) | Add/edit/soft-remove student | `/admin/students` batch cards | Add, edit, remove a student |
| 1.7 | People and roles (F-PROG-08) | Invite/resend/revoke/deactivate/remove; invite email to outbox | Settings → People and roles | Invite faculty → email in /outlook → they sign in → active |
| 1.8 | COs + CO-PO (F-PROG-04) | Propose/approve, matrix 1–3 | `/faculty/courses/[id]` + admin view; keyboard grid | Faculty proposes, admin approves; matrix by keyboard |
| 1.9 | Policies (F-PROG-05, 11) | Versioned policies incl. languages, accessibility, retention | Settings → Policies | Change a threshold → new version; amber < red enforced |
| 1.10 | Rubric templates (F-PROG-06) | CRUD + publish | `/admin/templates` | Create template (marks = 10), publish |
| 1.11 | Dashboard + faculty home (F-PROG-07) | `/v1/terms/:id/progress`, `/v1/faculty/me/courses` | `/admin` KPIs + grid, `/faculty` course cards | Numbers match seed; faculty see only their courses; students blocked |

M1 is done when every check passes and M0's suite still passes. Commit after each feature.
