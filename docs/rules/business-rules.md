# Business rules (Phase 1)

Rule IDs (`BR-nn`) are cited in code comments and tests. Values marked *policy* come from programme policies (admin-set, assessment may override within limits); defaults in brackets.

## Authority
- **BR-01** Faculty make every final grade decision. AI output is always a *draft* until a Faculty (course owner) approves it.
- **BR-02** Students see nothing about scores, integrity lights or feedback until faculty publish grades for that assessment.
- **BR-03** Published grades change only through an appeal outcome or a faculty re-publish, both audited.

## Programme & assessment setup
- **BR-04** Every rubric criterion maps to ≥1 CO; every CO maps to POs via the course CO-PO matrix (correlation 1/2/3).
- **BR-05** Each rubric criterion carries marks and the marks add up to the assessment's grade scale (default 10, as in the approved prototype; a criterion's weight = its marks ÷ total). *(Changed 2 Dec 2026 to follow the prototype, which shows marks per criterion and grades out of 10, not weights summing to 100.)* Rubric is locked once the assessment is published (edits need a new version before first submission only).
- **BR-06** Deadlines: `opens_at < team_lock_at < due_at`; viva window opens on viva unlock and closes after *policy* [72 h].
- **BR-07** Late submissions accepted until *policy* hard cutoff [3 days after due]; penalty per *policy* [10% per day]; flagged "late" on receipt and scorecard.
- **BR-08** Starter code/templates uploaded by faculty are excluded from similarity.

## Teams & submissions
- **BR-09** Team size within assessment min/max. After team lock, membership changes only by faculty.
- **BR-10** Each team member must claim ≥1 module/section; every module must have an owner before final submit.
- **BR-11** Teammates may confirm or dispute a claim until *policy* [48 h after due]. A dispute notifies teammates and faculty and shows on the scorecard; unresolved disputes are decided by faculty.
- **BR-12** Every upload produces a receipt: server timestamp + SHA-256 per file. Re-submission before deadline replaces the active version; all versions are retained.

## Integrity
- **BR-13** Similarity light per *policy* thresholds [green ≤20%, amber 21–30%, red >30%], computed after excluding starter files and quoted/cited text. Oral Authorship Confidence light per *policy* thresholds [green ≥80%, amber 65–79%, red <65%]. Viva score colour [green ≥7.5, amber 6.0–7.4, red <6.0 out of 10]. *(Defaults changed 2 Dec 2026 to the prototype's Policies page: flag similarity above 30%, flag authorship below 65%.)*
- **BR-14** A citation that cannot be found in Crossref/OpenAlex is flagged "unverified", not "fake"; faculty decide.
- **BR-15** Viva unlocks only after integrity processing completes (or fails after retries, in which case viva unlocks and faculty are notified).
- **BR-16** Integrity signals are evidence for faculty, never automatic penalties.

## AI viva
- **BR-17** Viva requires recorded consent (BR-41), camera on, a passed identity check (BR-40) and, in voice mode, a passed mic check. Warm-up question is never scored.
- **BR-18** Scored portion lasts 5–8 min (*assessment config*). Questions are grounded only in the student's submission and the rubric.
- **BR-19** Team assessments: ~70% of questions on the student's owned modules, ~30% on overall project cohesion. Individual: 100% on own work.
- **BR-20** Connection drops: the room holds for up to 3 min and the session resumes from the last completed turn with the timer paused. More than 2 drops in one attempt, or a hold longer than 3 min, marks the attempt **Interrupted** (`interrupted`); faculty may grant a retake (BR-22). There is no longer resume window.
- **BR-21** One practice viva per student per assessment; never scored, never shown to faculty.
- **BR-22** Retakes only by faculty grant (on appeal or failure); max *policy* [1].

## Scoring
- **BR-23** Scoring uses transcript text only, never audio (accent-bias control). Audio is kept only to cut 15-second proof clips.
- **BR-24** Each viva + submission is scored independently by two models (Gemini Flash and Gemini Pro). If they differ by **more than 1 point on any rubric criterion** (raw points on that criterion's scale), the case is red. Otherwise (models agree) the draft score shown is the mean of the two, rounded to the criterion's step.
- **BR-25** Every criterion score cites evidence (transcript quote with timestamp and/or file location).
- **BR-26** Two-part integrity light: Similarity % + Oral Authorship Confidence % (thresholds BR-13). Case colour = worst of: similarity light, authorship light, cross-check result (BR-24 disagreement = red), unresolved dispute (amber), unverified citations (*policy* [flag at 2 or more = amber]; citations alone never make a case red). *(Changed 2 Dec 2026: the prototype's policy is "Flag missing citations: 2 or more" and shows 2 missing as amber.)*
- **BR-27** Team split score: each member's score = team criteria for shared deliverable + individual viva and contribution evidence for owned modules; faculty can adjust each member separately.

## Grading queue
- **BR-28** Queue order: red → amber → green, then by submission time.
- **BR-29** Bulk approve is allowed only for green cases. Red cases require opening the evidence card.
- **BR-30** Any faculty edit to an AI draft score records old value, new value, actor and optional reason.

## Results & appeals
- **BR-31** Publish is per assessment (all approved cases); unapproved cases block publish unless faculty explicitly publish partial.
- **BR-32** Appeals open from publish for *policy* [7 days]; one appeal per student per assessment; must state the grade the student thinks is fair and a reason; disputed criteria and evidence are optional. *(Changed 2 Dec 2026: the prototype's appeal form asks for a requested grade, not criteria.)*
- **BR-33** Appeal re-opens the case for faculty only; outcomes: grade kept (with reply), grade revised (with reply), re-evaluation by viva retake (student has 7 days to take it); faculty may also ask for more evidence (appeal stays open) and reopen a resolved appeal. Student is notified.

## Reports & audit
- **BR-34** CO attainment computed from approved, published criterion scores only, using the programme's attainment levels (*policy*).
- **BR-35** Audit log is append-only and exportable by Programme Admin; covers logins, role switches, rubric/policy changes, grade edits, approvals, publishes, appeals, exports.

## Data
- **BR-36** No real student data on free-tier Gemini; production requires paid tier with no-training terms.
- **BR-37** Retention per programme policy (F-PROG-11): viva recordings (audio, video and proof clips) deleted *policy* [30 days] after the appeal window closes; integrity reports deleted *policy* [180 days] after grade publication; face-match photos deleted right after the match; transcripts and grades kept with the grade record. *(Changed 2 Dec 2026 from "appeal window + 90 days" to the prototype's 30 days.)*

## Added from the approved prototype (2 Dec 2026)

### Viva
- **BR-38** Each question can be repeated *policy* [1] time. Per-question answer time: spoken 75 s, coding 240 s; the scored viva runs *assessment config* [8 min] (5, 6 or 8). When a question's time runs out the viva moves on. Asking for help pauses the timer; leaving saves answers and the student may rejoin until the viva window closes.
- **BR-40** When the assessment requires it (default on), the student's face must match their ID card photo before joining, and the camera stays on for the whole viva (also in text-only mode). The match photo is deleted right after the match and never stored with the recording.
- **BR-42** The viva is offered in the languages the programme admin enables (English always; supported: English, Hindi, Tamil, Telugu, Marathi, Bengali, Kannada, Malayalam, Gujarati; prototype default set: the first six). The student may answer in the chosen language or English. Answers are scored on meaning: accent, grammar and fluency are never scored unless the rubric assesses communication and says so. Faculty see the original answer and an English translation side by side.
- **BR-43** Text-only viva is available only with an approved accommodation. Same questions, same rubric; only the way of answering changes. Extra time *policy* [50%] (options 25%, 50%, 100%) applies to every viva that term. Approver *policy* [programme office] (or course faculty). Students request it through a grievance.
- **BR-44** Coding questions run tests in a sandbox with a 2-second limit; students may run tests any number of times and may submit without running them (noted in the record). Leaving the viva window is noted in the viva record.

### Grading
- **BR-39** A red case cannot be approved until the faculty member has watched at least one flagged viva clip on the evidence card.
- **BR-51** "Ask to resubmit" gives the student a new deadline of 7 days. Faculty private notes on a student are visible to faculty only, never to the student.

### Consent, privacy and data (DPDP Act 2023)
- **BR-41** Consent is asked before every viva. Viva recording and face match are required to take a viva; anonymised use of scores for rubric research is optional. Optional consent can be withdrawn at any time; withdrawing required consent means the student must give it again before their next viva.
- **BR-46** Data requests (export, correction, deletion) are due within: export 72 hours, correction 3 working days, deletion 30 days. Deletion removes ProjX data after the course ends, except grades the university must keep by law. Every request and action is audited.
- **BR-47** Always on (not configurable): data stored in India (Supabase Mumbai), encrypted in transit and at rest (TLS, AES-256), student work never used to train AI (paid Gemini tier, BR-36), every view of student work logged in the access log.

### Grievances
- **BR-45** Grievances (non-grade problems) go to the programme office, which replies within 3 working days. Only the student and the programme office see a grievance (plus the faculty member it is forwarded to). Status: Open → In progress (after a reply or forward) → Resolved; the student may withdraw while open; the office may reopen.
- **BR-52** A student may add evidence to an open appeal or withdraw it; a withdrawn appeal cannot be raised again for that grade.

### People, rosters and nudges
- **BR-48** Only the programme admin invites faculty and admins. Pending invites can be resent or revoked; an invite link expires after 7 days *(value not shown in the prototype; assumed)*. Deactivated users cannot sign in; removed users lose access but their actions stay in the audit log. An admin cannot deactivate or remove themselves.
- **BR-49** Imports accept .csv or .xlsx up to 10 MB for students, faculty or teams. Rows failing checks (non-university email, duplicate roll number, unknown section) are fixed inline or skipped. An import can be undone: everyone it added is removed, except people who already signed in, who keep their account until removed.
- **BR-50** Automatic nudges (on by default, faculty can switch off per assessment): 48 hours before the deadline if not submitted; 24 hours before the viva closes if not taken; straight away when processing fails. Manual nudges are always allowed.

