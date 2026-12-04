# Screen inventory (Phase 1 MVP)

Every screen, drawer and modal in the approved prototype ([`source/projx-prototype.html`](source/projx-prototype.html)), with the prototype route (`#hash`) so designers and engineers can open it. ID format: `W-` web, then the role (`SH` shared, `STU`, `FAC`, `TA`, `ADM`), then a number; a trailing `m` marks a modal or drawer that belongs to that screen. Mobile twins use the same number with `M-` (see the last section).

**Status:** every screen listed here is **Designed** (present in the prototype). It changes to **Built** when it ships. Standard states for data screens (loading skeleton, empty, error with retry, offline on mobile) apply everywhere and are listed only where the prototype shows something specific.

Feature IDs link to the [PRD](../prd/01-phase1-assessment-studio.md). IDs marked *new* were added from the prototype on 2 Dec 2026.

## Shared

| ID | Screen | Route | Key elements | States | Features |
|---|---|---|---|---|---|
| W-SH-01 | Sign in | `#signin` | Split layout: brand panel (headline "Grades backed by proof of who did the work.", sample proof-trail card) + form. "Sign in with university SSO" primary button; "or use a one-time code": university email → 6-digit code → Verify; "Invite-only" note; theme toggle | Unknown email ("No ProjX account for this email"), wrong code, code sent ("Check your email"), use a different email | F-AUTH-01 |
| W-SH-01m | Choose role (demo only) | – | Three role cards (Programme Admin, Faculty, Student). In the product the role comes from the university | – | F-AUTH-02 |
| W-SH-02 | Notifications menu | header bell | Popover list: title, meta ("Today · email sent"), deep link; "Mark all as read"; unread dot on the bell | Per role lists | F-NOTIF-01 |
| W-SH-03 | Account menu | header avatar | Name, role, Profile and settings, Sign out | – | F-AUTH-04 |
| W-SH-04 | Role switcher | header | "Role" select (Programme admin, Faculty, Student) | Hidden for single-role users | F-AUTH-02 |
| W-SH-05 | About this page | "i" by every title | Popover: purpose, "What you can do here"; Outcomes adds "How it works" steps | – | – |
| W-SH-06m | Form modal | – | Generic labelled fields (* required), Cancel / Save. Used for every add/edit form | Required field toast | – |
| W-SH-07m | Confirm modal | – | Title, consequence sentence, Cancel + red filled confirm ("Delete", "Remove", "Withdraw", "Publish grades", "Undo import") | – | – |

## Student

| ID | Screen | Route | Key elements | States | Features |
|---|---|---|---|---|---|
| W-STU-01 | My assessments (landing) | `#student-tasks` | "Show" filter (All, Your move, With faculty, Graded); table: assessment + course/team, 5-step progress (Brief, Submit, Checks, Viva, Graded) + due date, status pill, actions (Start viva, Submit, Form a team, Receipt, Feedback) | Empty "Nothing here right now" | F-SUB-01, F-SUB-06 |
| W-STU-02 | Overview | `#student-home` | Greeting; next-step banner ("Your viva … is open" / "Viva done…"); 4 stats (open tasks, average grade, course outcomes met, vivas taken); Coming up; Recent activity | Viva done variant | F-RES-01, F-NOTIF-01 |
| W-STU-03 | Assessment brief and team | `#student-brief` | Brief; rubric table (criterion, marks, CO chip); deadlines trail (team locks, opens, due + late rule, viva window); viva rules list; **Your team** card: pending invite banner (Decline / Accept and join), Create a team, members with Joined/Invited pills, "+ Invite a classmate", Leave team, lock note | No team, invited, in team, locked | F-SUB-01, F-TEAM-01 |
| W-STU-03m | Create team / Invite classmate / Leave team | – | Form modals; confirm "Leave this team?" | – | F-TEAM-01 |
| W-STU-04 | Submit work | `#student-submit` | Drop zone (PDF, DOCX or ZIP, up to 50 MB) → upload bar + 4 live checks (fingerprinted, similarity, authorship, citation) with Clear pills, Replace file; optional repository link; "Which parts did you work on?" chips (questions focus on these); own-work declaration checkbox; Submit (enabled when upload + checks + declaration done); side brief, rubric, deadlines, viva rules | Uploading, checking | F-SUB-02, F-SUB-03, F-SUB-05 |
| W-STU-05 | Submitted | `#student-submit` (done) | Receipt facts (received time, file fingerprint, files), processing trail, Copy receipt | – | F-SUB-05, F-SUB-06 |
| W-STU-06 | Receipt, processing and module claims | `#student-receipt` | Receipt facts (time IST, fingerprint, files), "Keep this receipt"; Processing trail with results (similarity 8%, authorship 94%, citations 6/6, viva unlocked); **Module claims**: your claim, teammates' claims with Confirm / Dispute, Confirmed/Disputed pills; Next step card | Claim pending, disputed | F-SUB-04, F-SUB-05, F-SUB-06 |
| W-STU-06m | Dispute claim | – | "What is wrong with this claim?" (required) | – | F-SUB-04 |
| W-STU-07 | Viva check ("Get ready for your viva") | `#student-viva` (stage check) | Camera preview with face frame and "Face matched" pill; mic/camera buttons + audio meter; **set-up block**: Viva language select (9 languages), "How you will answer" segmented Voice / Text only (Text only enabled only with an approved accommodation), fairness note, accommodation note or "Request text-only" link; numbered checks: Camera, Microphone (voice only), Identity (Verify my face); consent checkbox "I consent to this viva being recorded, and I will take it on my own"; Join viva (disabled until all done), Not now | Camera off, mic listening, face matching, text-only (no mic row) | F-VIVA-04, F-VIVA-09 *new*, F-VIVA-10 *new*, F-VIVA-11 *new*, F-PRIV-01 *new* |
| W-STU-08 | Viva briefing | stage brief | Examiner tile (speaking); "How this viva works": warm-up (not scored), 5 spoken (or written) questions, 1 coding question, your work on screen, "Say I don't know"; language/text-only note; Start the warm-up | Text-only, non-English | F-VIVA-05, F-VIVA-13 *new* |
| W-STU-09 | Warm-up | stage warm | Two tiles; warm-up card "not scored" (typing box in text-only); "I'm ready, start question 1" | – | F-VIVA-04 |
| W-STU-10 | Spoken / typed question | stage call | Header (Recording, Face in frame, Text only, language pills, 6 question pills, `mm:ss / 08:00`); tiles with speaking ring + meters; question card with captions (original language + English line); answer area: countdown + "Done answering" (voice) or typing box with word count, "spelling and grammar are not marked", "Send answer" (text); side panel tabs **Your work** (highlighted passage) / **Transcript**; control bar: mic, camera, CC, Repeat · 1 left, Leave, Transcript, Help | Examiner asking, your turn, mic off warning, ≤ 20 s amber timer, time up auto-advance | F-VIVA-05, F-VIVA-10, F-VIVA-11, F-VIVA-13 |
| W-STU-11 | Coding question | stage call (code) | Mini tiles; question card (example, rules, "Think aloud"); editor with line numbers, language select (JavaScript; Python and C++ disabled), Fill sample / Reset, console with per-test Pass/Fail, "Leaving this window is noted", time left, Run tests, Submit code | Running, error, 2-second stop, submitted without tests | F-VIVA-12 *new* |
| W-STU-12 | Check and submit viva | stage review | Answered questions list with Spoken/Coding pills and test result; honesty checkbox; Submit viva; "Report a problem with this viva" | – | F-VIVA-06, F-VIVA-13 |
| W-STU-13 | Viva submitted | stage done | Tick, time and duration, trail (recorded, faculty review within 5 working days, results), Back to home / My tasks | – | F-VIVA-06 |
| W-STU-10m | Viva help ("Having trouble?") | – | Options: examiner cannot hear me, video froze, did not understand, something else → "Sent to the exam help desk. Your viva timer is paused." | – | F-VIVA-13 |
| W-STU-10m2 | Leave the viva? | – | "Your answers so far are saved. You can rejoin until <close>." Stay / Leave | – | F-VIVA-13 |
| W-STU-14 | Results | `#student-results` | Graded list (cards with grade), note for pending capstone; detail: grade ring, Approved pill, "How the grade adds up" bars per criterion, faculty feedback, proof trail (submitted, checks, viva), "appeal within 7 days" + Raise an appeal | Not yet published | F-RES-01, F-APL-01 |
| W-STU-15m | Appeals and grievances (drawer) | header icon, `#student-help` | Raise a grievance / Raise a grade appeal; explainer cards (appeal → faculty, 7 days; grievance → programme office); tabs Grade appeals / Grievances; cards with tracker (Submitted, Under review, Decision), grade vs requested, goes to, reason, replies; Add evidence / Add details, Withdraw; retake banner "Book your retake within 7 days" | Empty tabs | F-APL-01, F-APL-03, F-GRV-01 *new* |
| W-STU-15m2 | Raise a grade appeal | – | Which grade, grade you think is fair (out of 10), why (required), evidence | – | F-APL-01 |
| W-STU-15m3 | Raise a grievance / Request text-only | – | Category (5), short title, what happened and when; text-only request pre-fills "Accessibility or accommodation" | – | F-GRV-01, F-ACC-01 *new* |

## Faculty

| ID | Screen | Route | Key elements | States | Features |
|---|---|---|---|---|---|
| W-FAC-01 | My courses (landing) | `#faculty-home` | Batch select; 4 KPIs (students, submitted, vivas taken, waiting for you); Needs your attention list; Coming up (viva closes, grades due, appeal window); Course outcomes card with PO chips + "Propose a change"; assessments table + New assessment | Nothing needs you | F-ASMT-01, F-PROG-04 |
| W-FAC-01m | Propose a change to course outcomes | – | Outcome select, proposed wording and PO mapping | – | F-PROG-04 |
| W-FAC-02 | Students | `#faculty-students` | Batch (or all), status filter with counts, search; one card per batch (faculty, size, submitted, "Nudge N late"); table: student, team and part, status, integrity, grade, View profile. Admin variant: Add student, Edit, Remove | No students with status | F-ASMT-01, F-SUB-07, F-PROG-10 *new* |
| W-FAC-02a | Student profile | `#faculty-student` | Hero: name, status, roll, batch, email; Message, Open evidence card, Ask to resubmit; facts (CGPA, attendance, team, part, vivas, account); assessments this term; course outcomes bars; integrity history; latest viva ring; **Viva accommodations** card (toggle, extra time 25/50/100%, approved by/when); **Private note** (save, update, delete); activity | No viva yet | F-GRADE-07 *new*, F-ACC-01 |
| W-FAC-02m | Message student | – | Textarea; "Sent in ProjX and by email. Logged on the student's record." | – | F-GRADE-07 |
| W-FAC-03 | Assessments | `#faculty-assess` | 4 KPIs (total, open, closed, draft); tabs All/Open/Closed/Draft; search, filters (type, batch), sort; table: type icon, title, batch chip, team/individual, due, submissions, progress, status; Edit + kebab (Grading queue, Submission tracker, Manage teams, Duplicate, Close/Publish/Reopen, Delete) | No match | F-ASMT-02, F-ASMT-03 |
| W-FAC-04 | Create / Edit assessment | `#faculty-create` | 3 steps: **Basics** (title, who submits, type, late policy, team lock + size, opens, due, weight, brief, starter files to exclude); **Rubric and outcomes** (start from template, criterion rows: name, marks, CO, PO; add/remove; total marks); **Viva and publish** (length 5/6/8 min, questions 4/6/8, examiner focus chips, languages set by admin, accommodation note "2 students have one", require camera and face match, Run test viva, audience summary); Save draft, Back/Next, Publish | Edit mode | F-ASMT-02, F-RUB-01, F-RUB-03, F-VIVA-01, F-VIVA-02 |
| W-FAC-04m | Test viva | – | Questions the examiner would ask on a sample file; nothing saved | – | F-VIVA-02 |
| W-FAC-05 | Teams | `#faculty-teams` | Unassigned students banner + Nudge them; team cards (members, size pill, project, Edit/Delete); Import teams CSV, Lock/Unlock teams, Create team | Locked | F-TEAM-01, F-TEAM-02 |
| W-FAC-05a | Submission tracker | `#faculty-tracker` | Batch; KPIs (submitted, late, viva not taken, stuck); **Automatic nudges** toggle + 3 rules; table: status, detail, last nudged, Nudge; Nudge all late or stuck | Processing failed row | F-SUB-07 |
| W-FAC-06 | Grading queue | `#faculty-board` | Batch; Publish grades; CO attainment report (after publish); KPIs (total, reviewed, needs attention, ready to approve); segmented progress bar + legend; tabs All/To review/Approved/Published; search, filters (status, integrity), sort (priority, viva, AI grade, name); rows (see design system); bulk bar: Clear, Message selected, Approve selected | No match | F-GRADE-01, F-GRADE-03, F-GRADE-04 |
| W-FAC-06m | Publish grades / CO attainment | – | Confirm "Publish N grades?" (appeal window starts, unreviewed excluded); CO attainment table + Send to programme admin | – | F-GRADE-04, F-RPT-01 |
| W-FAC-07 | Evidence card | `#faculty-review` | Rings: similarity, authorship, viva; **Viva moments** (three 15-s clips, lock note "Watch a flagged clip to unlock Approve"); **Viva record** (mode, language, duration; original + English translation; fairness note; view is logged); citations found/not found; contribution split; **Scores** per criterion (editable, total /10); feedback memo (AI draft); Approve <total>; Ask a follow-up; Integrity committee | Red locked until clip watched; approved | F-GRADE-02, F-SCORE-01..06, F-VIVA-10, F-VIVA-11 |
| W-FAC-07m | Viva moment | – | Clip player with transcript line, Mark as watched | – | F-SCORE-04 |
| W-FAC-08 | Appeals | `#faculty-appeals` | KPIs (total, open, resolved, re-evaluation); tabs Open/Re-evaluation/Resolved/All; search, evidence filter, sort (newest, oldest, biggest gap); appeal cards: student, reason, evidence chips, current vs requested grade, status, Open evidence, split button **Keep grade and reply** ▾ (Revise grade, Send for re-evaluation (viva retake), Ask for more evidence), Reopen; age colour bar; pager (4 per page) | No appeals | F-APL-02, F-APL-03 |
| W-FAC-08m | Keep grade / Revise grade / Ask for more evidence | – | Reply textarea; new grade (out of 10) | – | F-APL-02 |
| W-TA-01 | My review work (TA) | `#faculty-home` as TA | Assigned red/amber cases, sent-to-faculty count, requests from faculty, "What you can do" permission list; queue shows "Send to faculty" instead of Approve | – | F-GRADE-05 |
| W-TA-01m | Assessment view (TA) | – | Read-only assessment summary | – | F-GRADE-05 |

## Programme admin (web only)

| ID | Screen | Route | Key elements | States | Features |
|---|---|---|---|---|---|
| W-ADM-01 | Programme dashboard | `#admin-home` | Accreditation reports button; 4 stats (enrolled, submitted, vivas taken, grading overdue); progress table by course and section (submitted, vivas, graded bars, status, Follow up); integrity trends by course with a short insight; term setup checklist (✓ / !) | Grading overdue | F-PROG-07 |
| W-ADM-02 | Settings → Term setup | `#admin-setup` | Settings tabs (Term setup, People and roles, Policies); term calendar (starts, submissions close, viva window ends, grades due); course sections table with Edit/Delete + Add section | Keep at least one section | F-PROG-02 |
| W-ADM-03 | Outcomes | `#admin-outcomes` | CO proposal banner (Send back / Approve); programme goals list (code, text, edit, delete, Add); CO-PO matrix per course (course select, legend, click to cycle 0–3) | Proposal pending | F-PROG-01, F-PROG-04 |
| W-ADM-04 | Rosters (import wizard) | `#admin-roster` | Sync from ERP (go-live); 4 steps: **Upload** (what's in the file: students / faculty / teams; target section; drop .csv/.xlsx up to 10 MB; sample file; smart import shown as Phase 2), **Match columns** (file column, sample, ProjX field, Matched/Skipped), **Check rows** (KPIs rows/ready/need fixing; inline fix or Remove), **Import** (send invite emails toggle; Import N → finished card); **Recent imports** table (file, type, by, when, result, Fix rows, Undo import) | Errors, all clear, done | F-PROG-03, F-PROG-09 *new* |
| W-ADM-05 | Settings → People and roles | `#admin-people` | Import staff CSV, Invite person; pending invites (Sent / Link expired, Resend, Revoke); tabs All/Faculty/Admins; table: person, role pill, sections, last active, Active/Deactivated, Edit, Deactivate/Activate, Remove (not on self) | – | F-PROG-08 *new* |
| W-ADM-06 | Settings → Policies | `#admin-policies` | Banner "Changes apply from the next assessment"; cards: Integrity (similarity 30%, authorship 65%, missing citations 2), Viva defaults (8 min, 1 repeat, 1 retake), Deadlines (late 3 days, 10% a day, appeal 7 days), What students can see (5 checkboxes), **Languages and fairness** (language chips, locked rules), **Accessibility** (extra time 50%, who approves), **Data security and privacy** (recordings 30 days after appeal window, integrity reports 180 days after publish, locked protections); Reset to defaults, Save | Locked "Always on" rows | F-PROG-05, F-PROG-11 *new* |
| W-ADM-07 | Rubric templates | `#admin-templates` | Tabs All/Published/Drafts, search, sort; accordion rows (criteria, marks, used by, status) expanding to criteria table + Edit criteria, Duplicate, Delete, Publish/Unpublish; Expand/Collapse all; New template | – | F-PROG-06 |
| W-ADM-07a | Template editor | `#admin-template` | Rename, Save; criteria table (reorder up/down, name, full-mark descriptor, marks, CO, Delete), total; where it is used | – | F-PROG-06 |
| W-ADM-08 | Reports | `#admin-reports` | Accordion: CO attainment by course, programme PO/PSO attainment, NBA SAR tables (3.1–3.3, Copy table), NAAC 2.6, integrity summary; each with Refresh, Download Excel, Download PDF; audit log table + Export | – | F-RPT-01, F-RPT-02, F-RPT-03, F-RPT-05 |
| W-ADM-09 | Grievances | `#admin-griev` | KPIs (total, open, in progress, resolved); tabs, search; cards with category, ref (GRV-nnnn), student text, replies; Forward to faculty, Reply, Resolve; Reopen | – | F-GRV-02 *new* |
| W-ADM-10 | Privacy and data | `#admin-privacy` | Change retention in Policies, Download privacy report; **Data requests** (tabs Open/Done/All; Export/Correction/Deletion pill, detail, raised, due; Reply, Send export / Mark corrected / Delete data); **Consent across students** (recording 98%, face match 97%, research 41%); **Protections always on**; DPO contact; **Access log** + Export CSV | – | F-PRIV-01..04 *new* |

## Mobile (Expo) twins

| Mobile ID | Web twin | Notes |
|---|---|---|
| M-SH-01 | W-SH-01 | SSO + email code |
| M-SH-02 | W-SH-02 | Notifications tab + push |
| M-STU-01..06 | W-STU-01..06 | Bottom tabs: My assessments, Overview, Viva, Results |
| M-STU-07..13 | W-STU-07..13 | Portrait viva: tiles stacked, "Your work" as a sheet; coding question shows a notice to use a laptop if the screen is narrower than 600 px (open question) |
| M-STU-14, M-STU-15 | W-STU-14, W-STU-15m | Drawer becomes a full-screen sheet |
| M-FAC-01 | W-FAC-01 | Read-only course list |
| M-FAC-06, M-FAC-07, M-FAC-08 | W-FAC-06, W-FAC-07, W-FAC-08 | Queue, evidence card (approve, memo), appeals |
| M-FAC-05a | W-FAC-05a | Read-only tracker + nudge (P1) |

Not designed in the prototype (still needed, use the design system): practice viva (F-VIVA-07), calibration (F-SCORE-07), LMS export picker (F-RPT-04), full notifications page, student privacy self-service page (see PRD F-PRIV-02 note), 404 / access denied.
