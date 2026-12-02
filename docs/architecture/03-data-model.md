# 03 Data Model

Postgres on Supabase, schema `app`, managed by Prisma migrations in `server/src/db`. All tables have `id uuid pk default gen_random_uuid()`, `created_at`, `updated_at`, and `institution_id` (the tenant key), unless noted otherwise.

## Entities

### Tenancy and people
| Table | Key columns |
|---|---|
| institutions | name, slug, sso_config jsonb, data_retention_days, settings jsonb |
| users | auth_user_id (Supabase), email (unique per institution), full_name, roll_no, phone, avatar_url, status |
| user_roles | user_id, role enum(student, faculty, ta, programme_admin, institution_admin), scope_type enum(institution, programme, course), scope_id |

### Programme setup (M1)
| Table | Key columns |
|---|---|
| programmes | name, code, accreditation_cycle, admin_user_ids via user_roles |
| program_outcomes | programme_id, code (PO1..PO12, PSO1..), kind enum(po, pso), description |
| terms | programme_id, name, starts_on, ends_on, status |
| courses | programme_id, term_id, code, title, credits |
| course_sections | course_id, name |
| course_staff | course_id, section_id null, user_id, role enum(faculty, ta) |
| enrollments | course_id, section_id, student_id, status |
| course_outcomes | course_id, code (CO1..), description, bloom_level, status enum(proposed, approved) |
| co_po_map | course_outcome_id, program_outcome_id, correlation smallint(1..3) |
| policies | programme_id, similarity_amber, similarity_red, authorship_amber, authorship_red, citation_flag_min, viva_languages text[], text_only_extra_pct (default 50), accommodation_approver enum(programme_office, faculty), recording_retention_days (default 30), integrity_report_retention_days (default 180), viva_defaults jsonb, late_policy jsonb, appeal_window_days, student_visibility jsonb, grading_due_days |
| roster_imports | programme_id, kind enum(students, staff, teams), section_id null, file_path, column_map jsonb, status enum(uploaded, mapped, checked, imported, undone), total_rows, error_rows, report jsonb, send_invites bool, imported_by, undone_at |
| roster_import_rows | import_id, row_no, data jsonb, error text null, fixed bool, created_entity_id null (used to undo) |
| staff_invites | programme_id, email, full_name, role enum(faculty, ta, programme_admin), sections jsonb, token_hash, sent_at, expires_at, accepted_at, revoked_at, invited_by |
| accommodations | student_id, term_id, kind enum(text_only_viva), extra_time_pct (25, 50, 100), active bool, approved_by, approved_at, source_grievance_id null |
| student_notes | student_id, author_id (faculty), body (encrypted), visible only to course staff |

### Assessment (M2)
| Table | Key columns |
|---|---|
| rubric_templates | programme_id null, owner_id, title, criteria jsonb, published bool |
| assessments | course_id, title, type enum(project, report, code, dissertation), mode enum(individual, team), team_min, team_max, team_lock_at, opens_at, due_at, late_policy jsonb, viva_config jsonb (duration_min, max_attempts, warmup, own_part_ratio=0.7, language, deadline_at), status enum(draft, published, closed, graded), syllabus_md, deliverables jsonb |
| rubric_criteria | assessment_id, order, title, description, max_score, weight, levels jsonb (descriptor per level) |
| criterion_outcomes | criterion_id, course_outcome_id, weight |
| exclusion_files | assessment_id, storage_path, sha256 (starter code/templates excluded from similarity) |

### Teams and submission (M3)
| Table | Key columns |
|---|---|
| teams | assessment_id, name, locked_at |
| team_members | team_id, student_id, role enum(lead, member), joined_at, invite_status |
| submissions | assessment_id, team_id null, submitter_id, version int, status (state machine in doc 01), submitted_at, is_late, repo_url, repo_commit_sha |
| submission_files | submission_id, storage_path, filename, mime, size_bytes, sha256, extracted_text_path |
| receipts | submission_id, receipt_no, sha256_manifest, issued_at, signature (HMAC) |
| module_claims | submission_id, student_id, label, file_refs jsonb (path + page/line ranges), description |
| claim_reviews | module_claim_id, reviewer_id, decision enum(confirm, dispute), comment |

### Integrity (M4)
| Table | Key columns |
|---|---|
| integrity_reports | submission_id, batch_similarity, web_similarity, code_similarity, citation_issues int, light enum(green, amber, red), status, computed_at |
| similarity_matches | integrity_report_id, source enum(batch, web, code), other_submission_id null, url null, score, spans jsonb |
| citation_checks | integrity_report_id, raw_reference, doi, resolved bool, matched_title, confidence, status enum(verified, mismatch, not_found) |
| contribution_signals | submission_id, student_id, git_commits, git_lines, doc_revisions, share_pct |
| fingerprints | submission_id, kind enum(text, code), minhash bytea, winnow_hashes int8[] (used for batch lookups) |

### Viva (M5)
| Table | Key columns |
|---|---|
| viva_sessions | submission_id, student_id, attempt_no, kind enum(practice, real, test), status enum(scheduled, consented, in_progress, completed, interrupted, failed), language, mode enum(voice, text_only), extra_time_pct, honesty_declared_at, livekit_room, started_at, ended_at, duration_s, consent_at, mic_check_ok, reconnects int |
| viva_plans | viva_session_id, questions jsonb (id, text, target enum(own, cohesion), criterion_id, module_claim_id), model_version |
| viva_turns | viva_session_id, seq, speaker enum(examiner, student), text, text_en (English translation, null when language is English), input enum(voice, typed, code), started_ms, ended_ms, question_id |
| viva_code_runs | viva_session_id, question_id, code, language, results jsonb (per test pass/fail, got), ran_at, submitted bool |
| viva_identity_checks | viva_session_id, result enum(matched, mismatch, error), score, provider, checked_at (no image stored) |
| viva_events | viva_session_id, kind enum(repeat, help_requested, left, rejoined, window_blur, timer_paused, time_up), at, data jsonb |
| viva_artifacts | viva_session_id, audio_path, transcript_path, duration_s |

### Scoring and grading (M6)
| Table | Key columns |
|---|---|
| ai_score_runs | submission_id, student_id, model enum(flash, pro), prompt_version, raw jsonb, tokens_in, tokens_out, cost_inr, latency_ms |
| scorecards | submission_id, student_id, status enum(draft, flagged, approved, published, appealed), total_ai, total_final, authorship_confidence, light, risk_rank, feedback_memo_md, approved_by, approved_at, published_at |
| scorecard_items | scorecard_id, criterion_id, ai_flash, ai_pro, ai_final, faculty_score null, delta_flag bool, rationale, evidence jsonb (quotes, turn ids, file refs) |
| proof_clips | scorecard_item_id, viva_session_id, start_ms, end_ms (≤15s), storage_path, caption |
| team_splits | submission_id, student_id, contribution_pct, adjusted_score |
| calibration_samples | assessment_id, faculty_id, submission_id, faculty_scores jsonb, ai_scores jsonb, agreement |

### Results, appeals, reports, platform (M7)
| Table | Key columns |
|---|---|
| appeals | scorecard_id, student_id, reason, criterion_ids uuid[], status enum(open, under_review, upheld, rejected, retake_granted), decided_by, decision_note, decided_at |
| reports | scope_type, scope_id, kind enum(co_attainment, po_attainment, naac, nba, lms_export, audit_export), status, file_path, params jsonb, requested_by |
| notifications | user_id, event, title, body, link, read_at, email_status |
| notification_prefs | user_id, event, email bool, in_app bool |
| audit_log | actor_id, actor_role, action, entity_type, entity_id, before jsonb, after jsonb, ip, user_agent, request_id, at (**append-only**) |

### Grievances, privacy and consent (added 2 Dec 2026 from the prototype)
| Table | Key columns |
|---|---|
| grievances | programme_id, student_id, ref (GRV-nnnn, unique), category enum(technical, accessibility, conduct, privacy, other), subject, detail, status enum(open, in_progress, resolved, withdrawn), forwarded_to null, resolved_at |
| grievance_messages | grievance_id, author_id, author_kind enum(student, programme_office, faculty), body, created_at |
| data_requests | programme_id, student_id, type enum(export, correction, deletion), detail, grievance_id null, due_at (export +72 h, correction +3 working days, deletion +30 days), status enum(open, done), completed_by, completed_at, export_file_path null |
| consents | student_id, viva_session_id null, item enum(recording, face_match, research), granted bool, text_version, at (append-only history; latest row wins) |
| access_log | actor_id, actor_role, action (e.g. watched_clip, opened_submission, viewed_record), student_id, entity_type, entity_id, at (**append-only**) |
| nudge_settings | assessment_id, auto_enabled bool (default true) |
| nudges | assessment_id, student_id, kind enum(deadline_48h, viva_24h, processing_failed, manual), sent_by null (null = automatic), sent_at |

## ERD (core)
```mermaid
erDiagram
  institutions ||--o{ programmes : has
  programmes ||--o{ program_outcomes : defines
  programmes ||--o{ terms : runs
  terms ||--o{ courses : contains
  courses ||--o{ course_outcomes : has
  course_outcomes ||--o{ co_po_map : maps
  program_outcomes ||--o{ co_po_map : maps
  courses ||--o{ enrollments : enrolls
  courses ||--o{ assessments : has
  assessments ||--o{ rubric_criteria : grades_by
  rubric_criteria ||--o{ criterion_outcomes : maps
  assessments ||--o{ teams : groups
  teams ||--o{ team_members : has
  assessments ||--o{ submissions : receives
  submissions ||--o{ submission_files : contains
  submissions ||--|| receipts : issues
  submissions ||--o{ module_claims : tags
  module_claims ||--o{ claim_reviews : reviewed
  submissions ||--|| integrity_reports : checked
  integrity_reports ||--o{ similarity_matches : finds
  integrity_reports ||--o{ citation_checks : verifies
  submissions ||--o{ viva_sessions : defended
  viva_sessions ||--o{ viva_turns : transcript
  submissions ||--o{ scorecards : per_student
  scorecards ||--o{ scorecard_items : per_criterion
  scorecard_items ||--o{ proof_clips : evidence
  scorecards ||--o{ appeals : contested
  users ||--o{ grievances : raises
  grievances ||--o{ grievance_messages : thread
  users ||--o{ data_requests : requests
  viva_sessions ||--o{ consents : records
  viva_sessions ||--o{ viva_code_runs : runs
```

## Attainment calculation
CO attainment for each assessment = % of students scoring ≥ the threshold (default 60% of max) on the criteria mapped to that CO, weighted by `criterion_outcomes.weight`. This maps to levels 1, 2 and 3 using policy cut-offs (for example 40/60/70%). PO attainment = Σ(CO attainment × correlation) / Σ correlation, taken over co_po_map. The calculation runs in the `reports` job and is cached as a report.

## Row-level security approach
- The API connects with the service role but **sets `request.jwt.claims`** per transaction (`set_config`), so RLS still applies as defence in depth. Business authorisation lives in NestJS guards.
- Policies use helper functions: `app.current_user_id()`, `app.has_role(role, scope_type, scope_id)`, `app.is_course_staff(course_id)`, `app.is_enrolled(course_id)`.
- Students: they can read only their own submissions, team rows, viva rows, and scorecards where `status='published'`.
- Faculty/TA: they can access rows for the courses in `course_staff`. TAs are blocked at the API layer from approve, publish and settings.
- Programme admin: read access across the programme. Write access to setup tables.
- Storage buckets `submissions`, `viva`, `reports` are private. They are reached only through API-issued signed URLs (upload URL 10 min, read URL 5 min). Paths look like `{institution}/{assessment}/{submission}/...`.

## Audit log
- The NestJS `AuditInterceptor` writes each mutating request with its before/after diff. A trigger on grade tables (`scorecards`, `scorecard_items`, `appeals`) also records changes made outside the API.
- The table is append-only: `REVOKE UPDATE, DELETE` and a trigger raises on any modification. Exports are CSV/JSONL via the `reports` job.

## Indexing (MVP)
`submissions(assessment_id,status)`, `scorecards(submission_id)`, `scorecards(status,risk_rank)`, `viva_turns(viva_session_id,seq)`, `notifications(user_id,read_at)`, `audit_log(entity_type,entity_id,at)`, GIN on `fingerprints.winnow_hashes`.
