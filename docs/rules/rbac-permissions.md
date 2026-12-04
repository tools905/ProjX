# RBAC permissions

## Roles
| Role | Scope |
|---|---|
| Institution Admin | Whole institution: SSO, integrations, data retention, programmes, user roles |
| Programme Admin | Own programme(s): POs, term, courses, rosters, policies, reports, audit |
| Faculty | Courses they own/guide |
| TA | Courses assigned; faculty screens without Approve, Publish, Settings |
| Student | Own enrolments, own team, own submissions |

One user may hold several roles; the active role is chosen in the header and checked on every request. Permissions are enforced in the API (guards + scoped queries) and backed by Supabase RLS.

## Matrix
✓ = allowed · S = own scope only · – = denied · R = read-only

| Action | Inst. Admin | Prog. Admin | Faculty | TA | Student |
|---|---|---|---|---|---|
| Configure SSO, integrations, retention | ✓ | – | – | – | – |
| Create programme, assign Programme Admins | ✓ | – | – | – | – |
| Define POs/PSOs | R | S | R | – | – |
| Create term, courses, sections | R | S | R | – | – |
| Edit (name, credits), archive or delete own course | – | S | S (course owner) | – | – |
| Assign faculty/TA to course | – | S | – | – | – |
| Import/edit student roster | – | S | R | R | – |
| Enter/approve COs and CO-PO matrix | R | S | S (saves are live, no approval) | R | – |
| Set programme policies | – | S | R | – | – |
| Publish rubric templates | – | S | – | – | – |
| Create/edit assessment & rubric | – | R | S | S (draft, no publish) | – |
| Configure / test viva | – | – | S | S (test only) | – |
| Publish assessment | – | – | S | – | – |
| Create/import/lock teams | – | – | S | S (no lock) | – |
| Form/join team, invite | – | – | – | – | S |
| View assessment brief & rubric | – | S | S | S | S (enrolled) |
| Submit work, claim modules | – | – | – | – | S |
| Confirm/dispute teammate claim | – | – | – | – | S (own team) |
| View submission tracker, send nudge | – | S (R) | S | S | – |
| Take practice / real viva | – | – | – | – | S |
| View scorecard, evidence, clips | – | R (aggregate) | S | S | – |
| Edit draft score / feedback memo | – | – | S | S (suggest) | – |
| Approve / bulk approve | – | – | S | – | – |
| Publish grades | – | – | S | – | – |
| View own grades & feedback (after publish) | – | – | – | – | S |
| Raise appeal | – | – | – | – | S (in window) |
| Answer appeal, grant retake | – | – | S | – | – |
| Run calibration | – | – | S | – | – |
| Course CO attainment report, LMS export | – | S | S | R | – |
| Programme CO-PO / NAAC / NBA reports | R | S | – | – | – |
| Progress grid, integrity trends | R | S | S (own courses) | – | – |
| Export audit log | ✓ | S | – | – | – |
| Invite / edit / deactivate / remove staff, resend or revoke invites | ✓ | S | – | – | – |
| Import students, staff or teams; undo an import | – | S | S (teams, own assessment) | – | – |
| Add / edit / remove a student in a section | – | S | R | R | – |
| Set language, accessibility and retention policies | ✓ (retention ceiling) | S | R | – | – |
| Grant / change viva accommodation | – | S (default approver) | S (if policy approver = faculty) | – | request (via grievance) |
| Choose viva language and answer mode | – | – | – | – | S (text-only only with accommodation) |
| View student profile | – | S | S | S (R) | – |
| Private note on a student | – | – | S | – | – |
| Message student, ask to resubmit | – | – | S | – | – |
| Raise / add details / withdraw grievance | – | – | – | – | S |
| Reply / forward / resolve / reopen grievance | – | S | S (forwarded to them: reply only) | – | – |
| View and complete data requests (export, correction, deletion) | ✓ | S | – | – | – |
| View consent overview, access log; download privacy report | ✓ | S | – | – | – |
| Give / withdraw own consent | – | – | – | – | S |
| Switch active role | ✓ | ✓ | ✓ | ✓ | ✓ |

## Mobile availability
Students: all Student actions (including grievances and the viva language/mode choice; the coding question shows a laptop notice on small screens). Faculty: view tracker, scorecard, clips, approve/bulk approve, adjust memo. TA, Programme Admin, Institution Admin: web only. Grievance inbox, privacy and data, people and imports are web only.

## Enforcement
- NestJS `@Roles()` guard + `ScopeGuard` resolving course/programme/team ownership.
- Score fields are excluded from Student responses until `assessment.grades_published_at` is set.
- Denied attempts are logged (not audited as mutations).
- Grievances are readable only by the raising student, programme admins of that programme, and a faculty member they are forwarded to (RLS on `grievances.programme_id` + `forwarded_to`).
- Every read of a submission, viva artifact, viva record or student profile by staff writes an `access_log` row (F-PRIV-03, BR-47).
