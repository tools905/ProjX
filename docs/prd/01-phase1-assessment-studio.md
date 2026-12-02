# 01 · Phase 1 PRD: Assessment Studio

Each feature has an ID, platforms (W = web, M = mobile), milestone, user stories, acceptance criteria (AC) and edge cases. Priority: **P0** = MVP blocker, **P1** = MVP should-have, **P2** = nice-to-have, can slip to the pilot.

---

## 1. Roles & permissions

| Capability | Inst. Admin | Prog. Admin | Faculty | TA | Student |
|---|---|---|---|---|---|
| SSO, integrations, data retention | ✅ | – | – | – | – |
| POs/PSOs, term, courses, sections | – | ✅ | view | view | – |
| Roster import, assign faculty/TA | – | ✅ | view | – | – |
| COs + CO-PO matrix | – | ✅ approve | ✅ propose | view | – |
| Programme policies | – | ✅ | view | view | – |
| Rubric templates (publish) | – | ✅ | use, propose | use | – |
| Create/edit assessment, rubric, viva config | – | – | ✅ | draft only | – |
| Publish assessment, lock teams | – | – | ✅ | – | – |
| Submission tracker, nudges | – | view | ✅ | ✅ | – |
| Grading queue: view evidence, edit draft | – | – | ✅ | ✅ | – |
| Approve / bulk approve / publish grades | – | – | ✅ | ❌ | – |
| Grant viva retake, answer appeals | – | – | ✅ | – | – |
| Settings (course/assessment) | – | ✅ | ✅ | ❌ | – |
| Reports: course CO attainment | – | ✅ | ✅ | – | – |
| Reports: programme CO-PO, NAAC/NBA, audit log | – | ✅ | – | – | – |
| Submit, tag modules, confirm/dispute | – | – | – | – | ✅ |
| Take viva / practice viva | – | – | test mode | – | ✅ |
| View published results, appeal | – | – | – | – | ✅ own |
| Invite and manage staff (people and roles) | – | ✅ | – | – | – |
| Add / edit / remove students in a section | – | ✅ | view | view | – |
| Grant viva accommodation (text-only, extra time) | – | ✅ (default approver) | ✅ if policy allows | – | request |
| Student profile, private notes, message, ask to resubmit | – | view | ✅ | view | – |
| Raise / track grievance | – | – | – | – | ✅ own |
| Answer, forward, resolve grievances | – | ✅ | forwarded only | – | – |
| Privacy and data: data requests, consent overview, access log | – | ✅ | – | – | own consent |

Rules: every access check runs on the API and is backed by Postgres RLS. Students never see scores, flags or the scorecard before publish. A user with several roles switches the active role from the header, and the switch is audited.

---

## 2. Features

### AUTH: Login & security (M0)

**F-AUTH-01 Sign-in (P0, W/M).** "Sign in with university SSO" (Google or Microsoft workspace via Supabase Auth for the pilot; SAML/OIDC is a go-live item, Institution Admin config), plus a **6-digit one-time code** sent to the university email as the fallback. Access is invite-only. *(Changed 2 Dec 2026: the approved prototype uses an email one-time code, not a magic link.)*
- Story: As any user, I sign in with my university account and land on my role's landing page.
- AC: an unknown email is rejected ("No ProjX account for this email") unless it is on a roster or staff list. A wrong code shows an inline error; the user can switch to a different email. Landing pages: Admin → Programme dashboard, Faculty/TA → My courses, Student → My assessments. Mobile uses the same auth (Expo AuthSession) and stores the session in SecureStore.
- Edge: the email domain doesn't match the institution; a user exists in two institutions (choose one at login); an expired session in the middle of a viva (the viva token is independent and refreshes silently).

**F-AUTH-02 Roles & role switcher (P0, W/M).** Many-to-many user↔role↔scope (institution, programme, course). The header switcher appears when a user has more than one role.

**F-AUTH-03 Audit trail (P0).** Append-only log of {actor, role, action, entity, before/after hash, IP, user agent, timestamp} for every write that touches grades, policies, rosters, rubrics, appeals and role switches. Exportable (F-RPT-05).

**F-AUTH-04 Encryption & sessions (P0).** TLS everywhere. Storage buckets are private and served through short-lived signed URLs. Sensitive columns are encrypted. Idle timeout is 30 min on web; mobile requires biometric re-auth after 7 days.

### PROG: Programme setup (M1), Programme Admin, web only

**F-PROG-01 Programme & outcomes (P0).** Define the programme, its accreditation cycle, POs (PO1–PO12 NBA defaults preloaded, editable) and PSOs.
- AC: POs are versioned per accreditation cycle. Editing a PO already linked to graded work creates a new version and keeps the history.

**F-PROG-02 Term, courses, sections (P0).** Term calendar (start, end, exam weeks), courses (code, name, credits, semester), sections, and faculty/TA assignment.

**F-PROG-03 Roster import (P0).** CSV upload (columns: roll_no, name, email, section, course_codes). Validation report lists accepted, rejected and duplicate rows with a reason per row. Fix rows inline and re-import. ERP sync is a go-live item.
- AC: 500 rows validate in < 5 s. Import is idempotent on roll_no + email. On errors, the "Roster import finished with errors" notification goes out.
- Edge: the same email under a different roll number; a student moved between sections after submitting (keep the submission, re-home it); non-UTF-8 CSV.

**F-PROG-04 COs & CO-PO matrix (P0).** COs per course, plus a CO-PO correlation matrix (0–3). Faculty propose, Admin approves (status: draft → proposed → approved).

**F-PROG-05 Programme policies (P0).** Integrity thresholds (similarity amber/red %, authorship-confidence amber/red %), viva defaults (length 5–8 min, attempts, practice allowed), late policy (grace hours, penalty %/day, hard cutoff), appeal window (days after publish), student visibility (show per-criterion scores, memo, similarity %), grading due date. Assessments inherit these defaults and faculty may tighten but not loosen them unless Admin allows it.

**F-PROG-06 Rubric templates (P1).** Admin publishes reusable rubric templates (Capstone report, Code project, Financial model, Dissertation).

**F-PROG-07 Programme dashboard / progress grid (P0).** Grid of course × {submitted %, vivas done %, graded %, published, overdue}. Click through to a course. Integrity trends chart (red/amber rates by course and term) (P1).

### ASMT: Assessment setup (M2), Faculty

**F-ASMT-01 My courses & course view (P0, W; M read-only list).** Courses with CO list and CO-PO mapping, roster, assessments.

**F-ASMT-02 Assessment builder (P0, W).** Guided wizard in **three steps**: 1 Basics (title, who submits, type, late policy, team lock date and size, opens, due, weight in final grade, brief, starter files to exclude) → 2 Rubric and outcomes (start from a template; criteria with marks, CO and PO) → 3 Viva and publish (length, number of questions, examiner focus, languages, camera and face match, test viva, audience summary). Save draft at any step. *(Changed 2 Dec 2026 from six steps to the prototype's three; deliverable settings sit in Basics.)* The field groups below still apply.
- Basics: title, type (report, code, financial model, dissertation, mixed), syllabus/brief (rich text and attachments), individual or team, team size min–max.
- Deliverables: accepted file types (pdf, docx, pptx, xlsx, ipynb, zip), max size (default 50 MB), Git repo allowed (GitHub/GitLab URL), required sections/modules list.
- Deadlines: open, submission due, team lock date, viva window close, late policy override.
- Exclusions: upload starter code or templates to exclude from similarity.
- AC: drafts autosave. Publishing validates that rubric weights sum to 100%, every criterion maps to ≥ 1 CO, and deadlines are in order (open < team lock ≤ due < viva close). On publish: "Assessment published" notification goes to enrolled students and appears in the audit log.
- Edge: editing after publish. Deadline extensions are allowed and notify students. Rubric edits after the first submission need a confirmation and are versioned. The type cannot change.

**F-ASMT-03 Clone assessment (P1).** Clone from a past term or another section.

### RUB: Rubric (M2)

**F-RUB-01 Rubric builder (P0, W).** Criteria with name, description, weight %, levels (e.g. 4 levels with descriptors and points), CO mapping (≥ 1), and derived PO mapping through the CO-PO matrix. Flag per criterion: "assessed from report", "assessed from viva", or both.

**F-RUB-02 Auto-suggested weighted matrix (P1).** Gemini suggests criteria and weights from the brief and COs. Faculty accept or edit each one. The suggestion is never applied silently.

**F-RUB-03 Templates (P1).** Pick an Admin template or one of my saved templates.

### VIVA config (M2/M5)

**F-VIVA-01 Viva configuration (P0, W).** Length (5, 6 or 8 min; default 8), number of questions (4, 6 or 8; default 6, which may include one coding question, F-VIVA-12), examiner focus chips (the student's own part, design choices, testing and results, sources used), own-module / cohesion split (default 70/30 for teams), languages (set by the programme admin, F-PROG-11; shown read-only), "Require camera and face match" (default on, F-VIVA-09), difficulty adapts, allowed attempts (1 by default), practice viva on/off, focus areas, banned topics.

**F-VIVA-02 Test mode (P1, W).** Faculty upload a sample file and run the viva themselves. The output is marked TEST and excluded from reports.

### TEAM: Teams (M3)

**F-TEAM-01 Team formation (P0, W/M).** Students create a team and invite classmates before the team lock date; invitees see an invite banner and **Accept and join** or **Decline**; members show Joined or Invited; a student may **Leave team** until it locks. Faculty can also create teams, import them by CSV, or auto-assign. "Team invite received" notification.
- AC: size limits enforced. One team per student per assessment. After the lock date only faculty can change teams.
- Edge: invitee is not on the roster; a student leaves after the team submitted (faculty-only change, submission kept); unlocked teams remain at the lock date (faculty is alerted and solo students are auto-placed or flagged).

**F-TEAM-02 Lock teams (P0, W).** Manual or automatic at the lock date.

### SUB: Submission (M3)

**F-SUB-01 Assessment brief (P0, W/M).** The student sees the rubric with COs, deadlines with a countdown, viva rules, team size, and visibility policy.

**F-SUB-02 Upload (P0, W/M).** Multiple files through resumable uploads to Supabase Storage (tus), or a Git repo URL plus branch/commit. Mobile supports the document picker and camera scan to PDF (P2).
- AC: server-side MIME check and ClamAV virus scan. One "final" submission per student or team. Resubmission is allowed until the due date and the last one counts (all versions kept).
- Edge: upload interrupted (resume); deadline passes during upload (the server timestamp when the upload started counts, if it finishes within 15 min); private repo (GitHub App install or a read token); repo force-pushed after the deadline (we snapshot the commit SHA at submit time and clone it).

**F-SUB-03 Module tagging (P0, W/M).** Each team member tags the modules or sections they own (from the required list, or free text pointing at file paths or page ranges). Every required module must have an owner before final submit.

**F-SUB-04 Teammate confirm / dispute (P0, W/M).** Teammates confirm or dispute each claim with a reason. A dispute triggers the "Teammate disputes a module claim" notification to the student and faculty, and an amber flag on the scorecard. Unresolved disputes do not block the viva.

**F-SUB-05 Receipt (P0, W/M).** Receipt with timestamp, SHA-256 per file (or commit SHA), and size. Downloadable as a PDF and emailed ("Submission received").

**F-SUB-06 Processing status (P0, W/M).** Live status: Received → Checking integrity → Viva unlocked → Viva done → Under review → Published. On failure: "Processing or viva failed" with retry.

**F-SUB-07 Submission tracker & nudges (P0 W, P1 M).** Faculty see a roster × status table with filters. Manual nudge (one student, selected students, "Nudge all late or stuck"), plus **automatic nudges** by scheduler with an On/Off toggle per assessment (default on): 48 h before the deadline if not submitted; 24 h before the viva closes if not taken; straight away when processing fails (BR-50). Shows "Last nudged" per student (auto or by whom). Faculty can also nudge students without a team (F-TEAM-01).

### INT: Integrity engine (M4), background jobs

**F-INT-01 Text extraction (P0).** PDF/DOCX/PPTX/XLSX/IPYNB → normalised text plus a structure map (sections, pages). Repo → source files with templates excluded.

**F-INT-02 Intra-batch similarity (P0).** Shingling/MinHash over the batch plus past terms of the same course, excluding starter files. Output: 0–100% with matched passages and partner submissions.

**F-INT-03 Code similarity (P0).** Token-based normalisation (identifiers stripped) with winnowing fingerprints across the batch.

**F-INT-04 Web similarity (P1).** Sampled distinctive passages are checked against the web using Gemini with Google Search grounding, then confirmed by fuzzy match. Matches are reported with URLs and labelled **indicative** in the UI. Cost is capped per submission.

**F-INT-05 Citation verification (P0).** Extract references, resolve them against Crossref/OpenAlex, and classify each as verified, not found (likely fabricated), or metadata mismatch.

**F-INT-06 Git authorship (P0 for repos).** Per-author commits, lines added in each owned module, commit timeline (last-minute dumps flagged), cross-checked against module claims.

**F-INT-07 Traffic lights (P0).** Two-part light: **Similarity %** (max of batch/web/code) and **Oral Authorship Confidence %** (from the viva, F-SCORE-03). Thresholds come from policy (defaults BR-13; case colour BR-26). Each is green, amber or red with the reasons listed.
- AC: a batch of 150 submissions finishes integrity checks in < 30 min. Each check is an idempotent pg-boss job with retries and its result stored separately. A failure in one check doesn't block the others (marked "check unavailable").

### VIVA: AI viva (M5)

**F-VIVA-03 Viva unlock (P0).** The viva unlocks when integrity extraction finishes (or after a 15-min max wait). The examiner dossier is pre-generated from the file, the owned modules, the rubric viva criteria and the integrity findings (e.g. ask about a flagged citation). "Viva unlocked" notification.

**F-VIVA-04 Pre-viva (P0, W/M).** One "Get ready" page: choose viva language (F-VIVA-10) and answer mode (Voice, or Text only with an accommodation, F-VIVA-11); camera on; mic check with level meter (voice only); identity check (F-VIVA-09); consent checkbox "I consent to this viva being recorded, and I will take it on my own" (F-PRIV-01); network check. **Join viva** is disabled until all pass and joining starts the recording. Then a briefing (question plan) and an **unscored warm-up question**.

**F-VIVA-05 Live viva room (P0, W/M).** Split screen: the student's own work (document viewer focused on the section being discussed) beside the examiner panel (speaking indicator, timer, question count, live captions). Voice through Gemini Live over LiveKit WebRTC. 5–8 minutes. Adaptive follow-ups. For teams, about 70% of questions are on owned modules and about 30% on project cohesion. The calm preset voice is the default.
- Mobile: portrait shows the work as a collapsible top sheet with the examiner panel below. The screen stays awake. Background or incoming-call interruptions pause the viva and the student can resume.
- AC: student-to-examiner latency p50 < 1 s. The full transcript is stored with timestamps per turn and the audio is stored for proof clips.
- Edge: **reconnect** — on a drop, the room holds for up to 3 min and resumes from the last completed turn, with the timer paused; more than 2 drops or a hold longer than 3 min sets status "Interrupted" and faculty can grant a retake. Silence longer than 20 s gets a re-prompt. Off-topic or prompt-injection attempts ("ignore your instructions") get a deflection and a note on the scorecard. A second voice detected adds an amber note (P2). Mic denied blocks entry and shows help.

**F-VIVA-06 Completion (P0).** Thank-you screen. Scores stay hidden until publish. The status changes to "Viva done".

**F-VIVA-07 Practice viva (P1, W/M).** One per student, scoring off, calm voice, live transcript on screen. It uses a generic sample question set or the student's own draft. It is never visible to faculty.

**F-VIVA-08 Retake (P0).** Faculty grant a retake with a reason (audited); max 1 per student by default (BR-22). The previous attempt is kept but marked superseded.

### SCORE: Draft scorecard (M6), background

**F-SCORE-01 Transcript-based scoring (P0).** Only the **text transcript** and the submission text are sent for scoring, never the audio (removes accent bias).

**F-SCORE-02 Dual-model cross-check (P0).** Gemini 3.5 Flash and Gemini 3.1 Pro score each rubric criterion independently with structured JSON: level, points, rationale, evidence quotes with transcript timestamps or page references. A difference greater than 1 point on any rubric criterion flags the case **red** for faculty (BR-24). When the models agree, the draft shows the mean of the two scores, rounded to the criterion step (BR-24).

**F-SCORE-03 Oral Authorship Confidence % (P0).** From viva answers on owned modules: depth, consistency with the submission, ability to explain specifics. Shown with the 2–3 strongest pieces of supporting and contradicting evidence.

**F-SCORE-04 Proof clips (P0).** 15-second audio clips cut around the key evidence timestamps, linked to their criterion.

**F-SCORE-05 Team split scores (P0).** Per-member score combining the shared report criteria with individual viva and authorship criteria. The contribution split is shown with the Git and claim evidence.

**F-SCORE-06 Feedback memo draft (P0).** A personalised memo: strengths, improvements, and per-criterion comments in plain language.

**F-SCORE-07 Faculty calibration (P1).** Faculty blind-grade 3–5 sample vivas. The screen shows AI vs faculty agreement per criterion and overall. Separately, a 20-sample human-scored calibration set (dummy data) gates prompt changes in CI.

### GRADE: Grading (M6)

**F-GRADE-01 Grading queue (P0, W/M).** Sorted red → amber → green, then by name. Filters: section, light, disputes, citation flags, model disagreement. Shows progress (graded/total). "All vivas done, grading queue ready" notification. Red cases appear in a daily digest email.

**F-GRADE-02 60-second evidence card (P0, W/M).** One screen per student: traffic lights, per-criterion draft scores with rationale and evidence, proof clip players, flagged citations, similarity matches (side by side on web; summary on mobile), contribution split, memo. Faculty can edit any score (reason required if it changes by more than 1 level), edit the memo, and Approve. For a **red** case, Approve is disabled until at least one flagged viva clip has been watched and marked watched (BR-39). Also: Ask a follow-up (sends a question to the student), Send to the integrity committee. The viva record shows mode (Voice / Text only + extra time), language, duration, and the original answer beside its English translation. Keyboard shortcuts on web (J/K next/previous, A approve, E edit). On mobile, swipe to the next case and approve from a sticky bottom bar.
- AC: card loads in < 1.5 s on 4G. The audit records the AI draft against the final value per criterion.

**F-GRADE-03 Bulk approve (P0, W; P1 M).** Select green cases → confirm a summary → approve. Not allowed for red or amber.

**F-GRADE-04 Publish grades (P0, W; M allowed with confirmation).** Publish for the whole assessment or selected sections. Every case must be approved; unapproved ones are listed. "Grades published" notification. The appeal window starts.

**F-GRADE-05 TA mode (P0).** TAs can open cards, add notes and suggest edits. Approve, Publish and Settings are hidden and blocked by the API.

**F-GRADE-06 Overdue grading (P1).** Past the policy grading date: "Grading overdue" goes to faculty and the Programme Admin.

### RES & APL: Results and appeals (M7)

**F-RES-01 Results view (P0, W/M).** Per-criterion scores and total (as policy allows), feedback memo, CO-level performance, a receipt link. Viva audio is not shown to students (P1 option: transcript).

**F-APL-01 Raise an appeal (P0, W/M).** Within the window (default 7 days from publish, BR-32): choose the grade, enter the grade you think is fair (out of 10), give a reason (minimum 50 characters), add optional evidence (links or files). While open the student can **add evidence** or **withdraw** (BR-52). Raised from Results or from the Appeals and grievances drawer. *(Changed 2 Dec 2026: requested grade replaces choosing criteria, per the prototype.)* One appeal per assessment. "Appeal raised" goes to faculty. The case returns to the faculty queue with an APPEAL badge.

**F-APL-02 Resolve an appeal (P0, W/M).** Faculty **keep the grade and reply**, **revise the grade** (new grade + reply), **send for re-evaluation** (viva retake, student has 7 days), or **ask for more evidence**; resolved appeals can be reopened. Inbox shows KPIs, tabs (Open, Re-evaluation, Resolved, All), search, evidence filter, sort (newest, oldest, biggest grade gap) and an age colour. "Appeal answered" goes to the student. The revised grade re-exports.

**F-APL-03 Appeal status tracking (P0, W/M).** Submitted → Under review → Resolved.

### RPT: Reports (M7)

**F-RPT-01 Course CO attainment (P0, W).** Per CO: % of students at or above the target level, from rubric criterion scores mapped to COs. Direct attainment, with indirect (survey) input as an optional field. PDF and XLSX.

**F-RPT-02 Programme CO-PO attainment (P0, W, Admin).** Aggregated through the CO-PO matrix (weighted 1/2/3) across courses. PDF with NBA-style tables.

**F-RPT-03 NAAC/NBA export pack (P1, W, Admin).** Criterion-wise evidence bundle (attainment tables, rubrics, sample evaluated work, audit summary).

**F-RPT-04 LMS grade export (P0, W).** CSV in Moodle/Canvas gradebook formats. API push is a go-live item.

**F-RPT-05 Audit log export (P0, W, Admin).** Filter by date, user, entity. CSV.

### NOTIF: Notifications (M7, with hooks from M1)

**F-NOTIF-01 In-app notification centre (P0, W/M).** Bell with unread count, list, deep links. Mobile adds Expo push notifications (P1) for the same events as email.

**F-NOTIF-02 Email via Gmail API (P0).** Templated and batched within Gmail sending limits. Per-user digest for red integrity cases.

**F-NOTIF-03 Scheduler (P0).** pg-boss cron for deadline reminders, overdue grading and digests.

| Event | Student | Faculty | Prog. Admin | Email |
|---|---|---|---|---|
| Assessment published | Yes | – | – | Yes |
| Team invite received | Yes | – | – | Yes |
| Deadline in 48 hours, not submitted | Yes | – | – | Yes |
| Submission received (receipt) | Yes | – | – | Yes |
| Teammate disputes a module claim | Yes | Yes | – | Yes |
| Viva unlocked | Yes | – | – | Yes |
| Viva deadline in 24 hours, not taken | Yes | – | – | Yes |
| Processing or viva failed | Yes | Yes | – | Yes |
| Red integrity case ready for review | – | Yes | – | Daily digest |
| All vivas done, grading queue ready | – | Yes | – | Yes |
| Grades published | Yes | – | – | Yes |
| Appeal raised | – | Yes | – | Yes |
| Appeal answered | Yes | – | – | Yes |
| Grading overdue past the set date | – | Yes | Yes | Yes |
| Roster import finished with errors | – | – | Yes | Yes |
| New grievance raised | – | – | Yes | Yes |
| Grievance answered or resolved | Yes | – | – | Yes |
| Grievance forwarded to faculty | – | Yes | – | Yes |
| Data request due within 24 hours | – | – | Yes | Yes |
| Staff invite (to the invitee) | – | Yes | Yes | Yes |

SMS/WhatsApp come in a later release.

---


### Features added from the approved prototype (2 Dec 2026)

These were found in the clickable prototype and were missing from this PRD. They are Phase 1 scope unless marked otherwise.

#### PROG additions (M1)

**F-PROG-08 People and roles (P0, W, Programme Admin).** Settings → People and roles lists faculty and programme admins with role, sections, last active and status.
- Stories: As a programme admin, I invite a faculty member or admin by name, university email, role and sections, so they can sign in. I resend or revoke a pending invite, edit someone's role and sections, deactivate or reactivate them, or remove them.
- AC: invites appear under "Pending invites" with "Sent <when>" or "Link expired" (BR-48); Resend refreshes the link; Revoke stops it working. Deactivated users cannot sign in. Remove keeps their past actions in the audit log. The admin cannot deactivate or remove themselves ("You" pill). "Import staff CSV" opens the import wizard (F-PROG-09) set to faculty. Tabs All / Faculty / Admins and search by name or email.
- Edge: inviting an email already active (show the existing person); invite accepted after role change (the latest role applies).

**F-PROG-09 Import wizard and import history (P0, W).** Extends F-PROG-03. A four-step wizard (Upload file → Match columns → Check rows → Import) for **students** (roll number, name, email, section), **faculty** (name, email, role, sections) and **project teams** (team name, member roll numbers, project title, section).
- Stories: As an admin I upload a .csv or .xlsx (≤ 10 MB), confirm how its columns map to ProjX fields, fix or remove failing rows inline, and import with or without sending invite emails. I see past imports and can undo one or fix its rows.
- AC: column matching is automatic with a per-column override and "Do not import"; row checks include non-university email, duplicate roll number and unknown section; the Check step shows rows in file / ready / need fixing; unfixed rows are skipped and counted; "Send invite emails now" sends claim-by-code invites. **Recent imports** shows file, type, by, when, result ("39 imported · 3 to fix"), **Fix rows**, **Undo import** (BR-49). All imports and undos are audited.
- Out of scope (Phase 2): "Smart import" of several mixed files at once (shown in the prototype as coming later). ERP sync stays go-live.

**F-PROG-10 Section roster management (P0, W, Programme Admin).** On the Students page the admin can **Add student** to a section (name, roll number, team, part), **Edit** and **Remove** a student.
- AC: removing asks for confirmation and keeps past grades in the audit log; faculty and TAs see the same page read-only with "View profile" and "Nudge N late".

**F-PROG-11 Inclusion and privacy policies (P0, W).** Extra cards on Settings → Policies:
- **Languages and fairness:** choose the viva languages students can pick (English always on; supported list in BR-42). Locked rules: accent, grammar and fluency are never scored (unless the rubric assesses communication); faculty see the original and an English translation.
- **Accessibility:** extra time for text-only vivas (default 50%); who approves text-only vivas (programme office or course faculty). Locked: same questions and rubric in text-only mode.
- **Data security and privacy:** delete viva recordings after N days from the end of the appeal window (default 30); delete integrity reports after N days from grade publication (default 180). Locked "Always on" rows (BR-47, BR-40, BR-41).
- AC: as F-PROG-05: changes apply from the next assessment, are audited, and Reset to defaults asks for confirmation.

#### VIVA additions (M5)

**F-VIVA-09 Identity check (P0, W/M).** Before joining, the student turns the camera on and selects "Verify my face"; the face is matched to the ID card photo on file.
- AC: Join is blocked until "Face matched"; the frame shows matching / matched states; "Face in frame" shows in the viva header; the match photo is deleted right after the match (BR-40). Faculty can switch the requirement off per assessment (F-VIVA-01).
- Edge: camera denied (help + retry); no ID photo on file (route to the programme office as a grievance); repeated mismatch after 3 tries (block and notify the programme office; faculty may grant a retake).
- Note: face matching runs server-side through a provider chosen at build (open question); the result, not the image, is stored.

**F-VIVA-10 Multi-language viva with English translation (P0, W/M).** The student picks the viva language on the check page from the languages the admin enabled (F-PROG-11).
- Stories: As a student I take my viva in Hindi (or another enabled language) and answer in it or in English. As faculty I read the original and an English translation side by side.
- AC: questions are spoken and captioned in the chosen language with an English line under each caption; the viva header shows a language pill; the transcript stores the original and the English translation per turn; scoring uses the English translation plus the original (meaning only, BR-42); the fairness note "You are scored on what you know, not on accent, grammar or fluency" is shown before joining and on the evidence card. *(Contradiction resolved: F-VIVA-01 said English only for the MVP; the prototype makes languages a Phase 1 feature.)*
- Edge: translation unavailable (store original, mark "translation pending", faculty notified); mixed-language answers.

**F-VIVA-11 Text-only viva (P0, W/M).** For students with an approved accommodation (F-ACC-01).
- AC: "Text only" in the answer-mode switch is enabled only with an accommodation; questions appear on screen, the student types (word count shown, "spelling and grammar are not marked"), "Send answer"; no microphone check; camera stays on; each question's time is multiplied by (1 + extra%); same questions and rubric; the briefing says "5 written questions, about two minutes each"; header pill "Text only"; faculty see "Text only · +50% time" on the viva record.

**F-VIVA-12 Coding question in the viva (P0, W; M shows a "use a laptop" notice on narrow screens).** A viva can include one coding question grounded in the student's submission (e.g. "Write smooth(readings, k)").
- AC: split layout with mini video tiles, the question with an example, and an editor (line numbers, tab inserts two spaces, JavaScript in the MVP; Python and C++ later); Fill sample / Reset for the demo only (not in production); **Run tests** in a sandbox any number of times with a 2-second stop and per-test Pass/Fail with expected vs got; **Submit code** (allowed without running tests, noted); up to 240 s; leaving the window is noted (BR-44). The code, test results and runs are stored with the transcript; the examiner can follow up about the code.
- Edge: infinite loop (stopped at 2 s with a message); syntax error (shown in the console); browser cannot start a worker (message, allow submit).

**F-VIVA-13 Viva room controls, review and submit (P0, W/M).** Extends F-VIVA-05/06.
- AC: controls: mic, camera, **CC** captions toggle, **Repeat** (count left, BR-38), **Leave** (confirm; answers saved; rejoin until the window closes), **Transcript** panel and **Your work** panel (highlighted source passage for the current question), **Help** ("Having trouble?" options; sending one pauses the timer and alerts the exam help desk). Per-question countdown (amber at 20 s; auto-advance at 0). After the last question: **Check and submit** page listing every answer, honesty declaration checkbox, **Submit viva**, "Report a problem with this viva". Done page: recorded, faculty review "usually within 5 working days", results notification.

#### ACC: Accessibility accommodations (M5)

**F-ACC-01 Viva accommodations (P0, W).** A per-student, per-term accommodation record: text-only viva with extra time.
- Stories: As a student with a speech difficulty I request a text-only viva (a grievance pre-filled with category "Accessibility or accommodation"). As the approver I turn the accommodation on from the student profile and pick extra time. As faculty I see how many students in my course have one when I set up a viva.
- AC: toggle On/Off on the student profile "Viva accommodations" card; extra time 25%, 50% (default) or 100%; shows "Approved by <who> · <date> · applies to every viva this term"; changes are audited; approver per policy (programme office by default, BR-43); the builder shows "N students in this course have one".

#### GRV: Grievances (M7)

**F-GRV-01 Raise and track a grievance (P0, W/M, Student).** From the **Appeals and grievances** drawer (header icon). Categories: technical problem during a viva or upload; accessibility or accommodation; unfair treatment or conduct; privacy or data concern; something else.
- AC: short title and "what happened, and when" required; reference `GRV-nnnn`; tracker Submitted → Under review → Decision; replies shown in order; "The programme office will reply within 3 working days"; while Open or In progress the student can **Add details** or **Withdraw**; the header icon shows a count of open appeals and grievances. Only the student and the programme office see it (BR-45).

**F-GRV-02 Grievance inbox (P0, W, Programme Admin).** KPIs (total, open, in progress, resolved), tabs, search by student, subject or reference.
- AC: **Reply** (moves Open → In progress), **Forward to faculty** (choose a faculty member; logged as a reply; faculty notified), **Resolve** (what was done, shown to the student), **Reopen**. "Reply within 3 working days" hint on open items. Privacy-category grievances that ask for export, correction or deletion also create a data request (F-PRIV-02).

#### PRIV: Privacy and data (M7, with consent in M5)

**F-PRIV-01 Consent and privacy choices (P0, W/M).** Consent is captured before every viva: recording and face match (required), anonymised scores for rubric research (optional).
- AC: consent text and version stored per viva; optional consent can be withdrawn at any time; withdrawing a required consent means the student must give it again before the next viva (BR-41). Admin sees **Consent across students** as percentages per item.
- Note: the prototype holds student-side toggles (recording, face check, research) in its state but has no student privacy page; the student UI is an open question (see §5).

**F-PRIV-02 DPDP data requests (P0, W, Programme Admin).** Export, correction and deletion requests under India's Digital Personal Data Protection Act, 2023.
- Stories: As a student I ask for a copy of my data, a correction, or deletion. As the programme admin I see each request with its due date and complete it.
- AC: requests arrive through a "Privacy or data concern" grievance (and a self-service endpoint for a future student page); list with tabs Open / Done / All, type pill, detail, raised, **due** (export 72 hours, correction 3 working days, deletion 30 days, BR-46); actions Reply, **Send export** (a downloadable archive of the student's ProjX data including viva transcripts), **Mark corrected**, **Delete data** (except grades the university must keep); all audited; "Data request due within 24 hours" notification.

**F-PRIV-03 Access log and privacy report (P0, W, Programme Admin).** Every time someone opens a student's submission, viva clip, viva record or profile, a row is written (who, what, student, when).
- AC: access log table with CSV export; "Download privacy report" (PDF: requests, consent, protections, retention); the viva record says "Your view of this recording is logged".

**F-PRIV-04 Retention and always-on protections (P0, backend).** Scheduled deletion per F-PROG-11 values (recordings and clips N days after the appeal window, integrity reports N days after publish, face-match images immediately) and a "Protections always on" panel (data in India, encryption, no AI training, logged access, DPO contact).
- AC: the cleanup job deletes on schedule and writes an audit row per deletion; the panel is read-only.

#### GRADE addition (M6)

**F-GRADE-07 Student profile for faculty (P1, W).** From any student name.
- AC: hero (name, status, roll, batch, email), facts (CGPA, attendance, team, part, vivas, account), assessments this term, CO bars, integrity history, latest viva, accommodations card (F-ACC-01), activity. Actions: **Message** (in ProjX and by email, logged on the record), **Open evidence card**, **Ask to resubmit** (new 7-day deadline, BR-51), **Private note** (save, update, delete; faculty only).
- Note: CGPA and attendance need an ERP feed; until go-live they come from the roster import or are hidden.

#### Already covered, extended above
Team invites (accept, decline, leave) → F-TEAM-01. Claim confirmation and dispute → F-SUB-04 (unchanged; the receipt page shows it). Auto-nudge toggle → F-SUB-07. Fairness notes → F-VIVA-10 and F-PROG-11.

---

## 3. Status model

`Submission: draft → submitted → processing → viva_unlocked → viva_in_progress → viva_done | viva_interrupted → scored → in_review → approved → published → appealed → resolved`

A student-visible status never reveals anything internal (no scores or lights before `published`).

## 4. Feature → milestone map

| Milestone | Features |
|---|---|
| M0 Foundation | AUTH-01..04, monorepo, CI, design system shell |
| M1 Programme setup | PROG-01..11 |
| M2 Assessment builder & rubric | ASMT-01..03, RUB-01..03, VIVA-01..02 |
| M3 Teams & submission | TEAM-01..02, SUB-01..07 |
| M4 Integrity engine | INT-01..07 |
| M5 AI viva | VIVA-03..13, ACC-01, PRIV-01 |
| M6 Scorecard & grading | SCORE-01..07, GRADE-01..07 |
| M7 Results, appeals, reports, notifications | RES-01, APL-01..03, RPT-01..05, NOTIF-01..03, GRV-01..02, PRIV-02..04 |
| M8 Hardening & pilot | Security test, load test (150 batch), SSO/LMS link, AI tuning on dummy data |

## 5. Open questions
1. Which LMS does the pilot university use (Moodle/Canvas/other) for the export format?
2. Web-similarity budget per submission (provider for the MVP: Gemini + Google Search grounding, results indicative; a dedicated provider such as Copyleaks could replace it at go-live).
3. ~~Retention period for viva audio~~ Resolved by the prototype: recordings deleted 30 days after the appeal window, integrity reports 180 days after publish (BR-37).
4. ~~Do students see their viva transcript after publish?~~ Resolved: yes by default (Policies → What students can see: rubric scores, feedback memo, own viva transcript on; similarity/authorship and AI suggested grade off).
5. ~~Language support beyond English?~~ Resolved: yes, F-VIVA-10.
6. Student privacy self-service page (consent toggles, "Export my data", "Correct my details", "Delete my data"): the prototype has the actions in code but no screen. Build it in Phase 1 or keep requests via grievances only?
7. Face-match provider and where the ID photo comes from (roster import or ERP).
8. Practice viva (F-VIVA-07) and calibration (F-SCORE-07) are not in the prototype. Keep, or move to the go-live track?
9. TA role is in the prototype code but not in its role switcher, and People and roles only invites Faculty and Programme admin. Confirm TAs are in Phase 1 and who invites them.
