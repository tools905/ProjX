# M2 Backend: Assessment Builder & Rubric

**Goal:** faculty create an assessment with a rubric mapped to COs and POs, set up the viva, test it, and publish.
**Features:** F-ASMT-01 My courses & course view, F-ASMT-02 Assessment builder (create/edit, deadlines & late policy, starter-code/template exclusions, publish), F-ASMT-03 Clone assessment, F-RUB-01 Rubric builder with CO/PO mapping, F-RUB-02 Auto-suggested weighted matrix, F-RUB-03 Rubric templates (programme-published), F-VIVA-01 Viva configuration, F-VIVA-02 Test mode on sample file.

## Data model
| Table | Key columns |
|---|---|
| `assessments` | id, course_id, title, type enum(`capstone`,`report`,`code`,`model`,`dissertation`), mode (`individual`,`team`), team_min, team_max, team_lock_at, opens_at, due_at, viva_due_at, late_policy jsonb, deliverables jsonb[], syllabus_md, status (`draft`,`published`,`closed`,`grades_published`), policy_version, grades_published_at |
| `assessment_exclusions` | assessment_id, file_id, kind (`starter_code`,`template`) |
| `rubrics` | id, assessment_id nullable, template_owner_programme_id nullable, title, total_points, is_template, published |
| `rubric_criteria` | id, rubric_id, order, title, description, max_points, weight_pct, scope (`report`,`viva`,`both`), levels jsonb[{label, points, descriptor}] |
| `criterion_outcomes` | criterion_id, course_outcome_id, weight |
| `viva_configs` | assessment_id, enabled, duration_min, duration_max, team_split_own_pct (70), warmup_enabled, language, voice_preset, attempts, practice_enabled, instructions_md, focus_topics[] |
| `viva_test_runs` | id, assessment_id, file_id, created_by, transcript, status |

## Auto-suggested weighted matrix (F-RUB-02)
`POST /v1/rubrics/:id/suggest-mapping` sends the rubric criteria and the course COs to Gemini Flash, using structured output (JSON schema). It returns, for each criterion, suggested COs with a weight and a one-line reason. A deterministic fallback is used if Gemini fails: keyword overlap. The derived criterion→PO weight equals the sum of CO weights × CO-PO strength, normalised. **Suggestions are never saved automatically.** Faculty must accept them.

## API
| Method | Path | Permission |
|---|---|---|
| CRUD | `/v1/courses/:id/assessments`, `/v1/assessments/:id` | assessment.manage (TA: read + edit draft, no settings) |
| POST | `/v1/assessments/:id/exclusions` (signed upload) | assessment.manage |
| GET | `/v1/rubric-templates?programmeId=` | faculty |
| POST | `/v1/assessments/:id/rubric/from-template/:templateId` | assessment.manage |
| PUT | `/v1/rubrics/:id` (criteria + levels + mappings, full replace, optimistic `version`) | assessment.manage |
| POST | `/v1/rubrics/:id/suggest-mapping` | assessment.manage |
| POST | `/v1/programmes/:id/rubric-templates` / publish | programme.manage |
| GET/PUT | `/v1/assessments/:id/viva-config` | assessment.settings |
| POST | `/v1/assessments/:id/viva-test` → creates LiveKit test room (M5 agent, `mode=test`) | assessment.settings |
| POST | `/v1/assessments/:id/publish` | assessment.publish |
| GET | `/v1/students/me/assessments` | student: published only, with own status |
| GET | `/v1/assessments/:id/brief` | student view: rubric, COs, deadlines, viva rules, team size |

## Publish validation (server, returns list of blocking issues)
- Rubric weights total 100%, and every criterion has at least 1 CO mapping.
- Every CO used is `approved` and mapped to a PO.
- `opens_at < due_at ≤ viva_due_at`, and every date is inside the term.
- Team mode: `team_min ≤ team_max`, and `team_lock_at < due_at`.
- Viva enabled: `duration_min ≥ 3`, `duration_max ≤ 15`, and `team_split_own_pct` between 50 and 90.
- On publish: snapshot the policy version, freeze the rubric (later edits create `rubric_revision`, which needs a reason and is audited), then publish `notify.assessment_published` to every enrolled student.

## Tasks
- [ ] M2-BE-01 Migrations + zod DTOs in shared
- [ ] M2-BE-02 Assessment CRUD + date validation + TA restrictions
- [ ] M2-BE-03 Exclusion file upload + fingerprint job hook (consumed in M4)
- [ ] M2-BE-04 Rubric CRUD with full-replace + optimistic locking
- [ ] M2-BE-05 Templates: programme publish, faculty clone
- [ ] M2-BE-06 Suggest-mapping with Gemini structured output + fallback + tests with recorded responses
- [ ] M2-BE-07 Viva config CRUD
- [ ] M2-BE-08 Publish validator + snapshot + notification fan-out
- [ ] M2-BE-09 Student assessments list + brief endpoint (no hidden data leak)
- [ ] M2-BE-10 Viva test-run endpoint (stub until M5, then wired)

## Acceptance criteria
- Publishing fails with a clear list when the rubric totals 95%, and succeeds once it is fixed.
- Students get an in-app notice and an email within 1 minute of publish.
- Editing the rubric after publish needs a reason and shows up in the audit log.
