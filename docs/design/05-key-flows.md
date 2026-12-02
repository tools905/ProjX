# Key flows

As built in the approved prototype ([`source/projx-prototype.html`](source/projx-prototype.html)). Screen IDs are from [04-screen-inventory.md](04-screen-inventory.md); rules from [business-rules.md](../rules/business-rules.md).

## 1. Sign in
1. W-SH-01: "Sign in with university SSO" (primary), or enter a university email → "Send code".
2. "Check your email": enter the 6-digit one-time code → Verify. Wrong code shows an inline error; "Use a different email" goes back.
3. The user lands on their role's landing page. Access is invite-only (accounts come from roster or staff imports, F-PROG-08/09).

## 2. Team formation (team assessments)
1. W-STU-03 shows a pending invite banner: **Accept and join** or **Decline**. Or **Create a team** (name) and **Invite a classmate** (up to the size limit, members show "Invited" until they accept).
2. A student can **Leave team** until it locks (confirm dialog). After the lock date only faculty can change teams (BR-09).
3. Faculty (W-FAC-05) see unassigned students, can nudge them, create/edit/delete teams, import a teams CSV and lock or unlock teams.

## 3. Submission and receipt
1. W-STU-04: drop a file (PDF, DOCX or ZIP, ≤ 50 MB) and/or add a repository link. Upload progress, then four checks tick in place: fingerprinted, similarity, authorship, citations.
2. Tag the parts you worked on (chips). "Your viva questions will focus on these."
3. Tick "I confirm this is my own work and I have cited every source I used." **Submit work** turns on only when the upload is done, checks have run and the box is ticked.
4. W-STU-05 receipt: received time, file fingerprint, files; processing trail (checks running, usually 10 minutes; viva unlocks and we notify you). Copy receipt.
5. For team work (W-STU-06): one member submits for the team; each member sees their own claim and **Confirms** or **Disputes** teammates' claims (dispute needs a reason and goes to faculty and the teammate, BR-11).

## 4. AI viva
Entry: "Start viva" from My assessments, Overview banner, receipt or the Viva nav item.

### 4.1 Check stage (W-STU-07)
1. **Set-up:** choose the **viva language** (English, Hindi, Tamil, Telugu, Marathi, Bengali, Kannada, Malayalam, Gujarati; the admin decides which are offered, F-PROG-11) and **how you will answer**: **Voice** or **Text only**. Text only is selectable only if the student has an approved accommodation; otherwise a "Request text-only" link opens a pre-filled grievance (F-ACC-01).
2. Fairness note: "You are scored on what you know, not on accent, grammar or fluency. Your faculty see your answers in <language> with an English translation."
3. Numbered checks, each turning into a ✓:
   - **Camera** on (turn on if off).
   - **Microphone** "Test microphone" → listening meter → "we can hear you". Hidden in text-only mode.
   - **Identity** "Verify my face" → oval frame pulses while matching → "Face matched to your ID card photo". Needs the camera on (F-VIVA-09).
   - **Consent:** "I consent to this viva being recorded, and I will take it on my own" (no notes, no other people, no other windows).
4. **Join viva** stays disabled until every check passes. Joining starts the recording ("You joined. Recording has started.").

### 4.2 Briefing and warm-up (W-STU-08, W-STU-09)
- Briefing in the call layout: about 8 minutes, only on your own part. Plan: 1 warm-up (not scored), 5 spoken questions (about a minute each; in text-only, 5 written questions, about two minutes each), 1 coding question (up to 4 minutes), your work stays on screen, say "I don't know" if you don't, faculty decide the grade.
- Warm-up: "Tell me your name, and the one part of this project you are proudest of." Not scored. "I'm ready, start question 1".

### 4.3 Question loop (W-STU-10)
1. **Asking:** the examiner tile shows the speaking ring and meter (text-only: "question on screen"). The question appears as a caption; in a non-English viva the original-language question is shown with an English line underneath.
2. **Your turn:** a per-question countdown starts (spoken 75 s, coding 240 s; text-only time × (1 + extra%), e.g. +50%). The timer turns amber at 20 s. Voice: speak, then **Done answering**. Text-only: type in the answer box (word count shown, "spelling and grammar are not marked"), then **Send answer**.
3. When time runs out: "Time is up for this question. Moving on." The next question starts.
4. Header: Recording pill, Face in frame, mode/language pills, question pills (mic or code icon; done = green, current = filled), overall timer `mm:ss / 08:00`.
5. Controls: mic, camera, **CC** captions on/off, **Repeat** (once per question, BR-38), red **Leave**, **Transcript** panel toggle, **Help (?)**.
6. Side panel: **Your work** (the report section the question is about, highlighted) or **Transcript** (examiner and student turns, live).
7. **Help:** "Having trouble?" options → "Sent to the exam help desk. Your viva timer is paused." Answers are saved as you go.
8. **Leave:** "Your answers so far are saved. You can rejoin until <viva close>."

### 4.4 Coding question (W-STU-11)
- Question with an example and rules; "Think aloud while you code. The examiner may ask about your choices next."
- Editor (JavaScript in the MVP; Python and C++ shown as disabled), Fill sample answer / Reset, **Run tests** as often as you like (sandboxed, stops after 2 seconds), console shows each test Pass/Fail with expected vs got.
- **Submit code** (a toast warns if tests were not run). "Leaving this window is noted in the viva record."
- The next spoken question can ask about the code (e.g. time complexity).

### 4.5 Review and submit (W-STU-12, W-STU-13)
1. List of every question with Spoken/Coding pill and test result. "Once you submit, you cannot change your answers."
2. Tick "I answered on my own, without help from people, notes or other tools." → **Submit viva**. Or "Report a problem with this viva" (help).
3. Done screen: recorded and transcribed → faculty review within about 5 working days → grade and feedback in Results. Scores stay hidden (BR-02).

## 5. Grading queue and evidence card
1. W-FAC-06 per batch: KPIs, segmented progress (red / amber / green), tabs All / To review / Approved / Published, sorted red → amber → green by default.
2. Each row: status pill + reason ("Viva answers do not match sections 2 and 5"), similarity / authorship / citation lights, viva score, share of work, AI grade.
3. **Review** opens W-FAC-07: rings, three 15-second **viva moments**, viva record (with translation for non-English vivas and a "Text only · +50% time" chip for accommodations), citations, contribution split, editable per-criterion scores (total /10), AI-drafted feedback memo.
4. For a **red** case, Approve stays disabled until the faculty member watches at least one flagged clip and marks it watched (BR-39). Other actions: Ask a follow-up, Integrity committee.
5. **Approve <score>** moves the case to Approved and opens the next case to review. **Undo** in the queue moves it back.
6. **Bulk:** select rows → Approve selected (only green rows are approved; red/amber are skipped with a message, BR-29) or Message selected.
7. **Publish grades:** confirm "Publish N grades?"; students see grade and feedback, the 7-day appeal window starts, unapproved cases are not published, grades are exported to the LMS. After publishing, the CO attainment report is available.

## 6. Appeals
1. Student, from Results (W-STU-14) or the drawer (W-STU-15m): **Raise a grade appeal** → which grade, the grade you think is fair, why (required), evidence. Only within 7 days of publish (BR-32). One per grade.
2. The drawer tracks it: Submitted → Under review → Decision, with the faculty reply. While open, the student can **Add evidence** or **Withdraw** (withdrawn appeals cannot be raised again for that grade).
3. Faculty (W-FAC-08): newest first, age bar (≤ 2 days red, ≤ 4 amber), reason, evidence chips, current vs requested grade. Decision via split button:
   - **Keep grade and reply** (reply required) → Resolved.
   - **Revise grade** (new grade + reply) → Resolved, grade updated.
   - **Send for re-evaluation (viva retake)** → student has 7 days to take the retake ("Go to viva").
   - **Ask for more evidence** → stays open.
   - **Reopen** a resolved appeal.

## 7. Grievances (non-grade problems)
1. Student drawer → **Raise a grievance**: category (technical problem during a viva or upload; accessibility or accommodation; unfair treatment or conduct; privacy or data concern; something else), short title, what happened and when. Gets a reference `GRV-nnnn`.
2. Programme office (W-ADM-09) replies within 3 working days: **Reply** (Open → In progress), **Forward to faculty**, **Resolve** (what was done, shown to the student), **Reopen**.
3. Student can add details or withdraw while it is open. Only the student and the programme office can see it.

## 8. Accommodation (text-only viva)
1. Student requests it (grievance, category "Accessibility or accommodation").
2. The approver (programme office by default, or course faculty per policy) turns on **Viva accommodations** on the student profile (W-FAC-02a) and picks extra time (25%, 50% default, 100%). It applies to every viva that term.
3. On the viva check the student can choose **Text only**: same questions and same rubric, typed answers, camera still on for identity, extra time on each question.
4. Faculty see the mode on the evidence card.

## 9. Data requests (DPDP)
1. Student raises a grievance marked "Privacy or data concern" (or, in future, a self-service request).
2. Admin (W-ADM-10) sees it under **Data requests** with type and due date: Export (72 hours), Correction (3 working days), Deletion (30 days).
3. Actions: Reply, **Send export**, **Mark corrected**, **Delete data** ("except grades the university must keep").

## 10. Roster import
Upload (choose kind and section, file) → Match columns (auto-matched, adjust or skip) → Check rows (fix inline or remove; e.g. non-university email, duplicate roll number, unknown section) → Import (optionally send invite emails) → finished. Recent imports list keeps history with **Undo import** and **Fix rows** for imports with errors.
