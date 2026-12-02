# 8. Client-requested features

The client asked for three features to be part of the Phase 1 MVP:

1. Text-only viva for students with speech disabilities
2. Multi-language viva to avoid scoring bias
3. Data security and privacy

All three are **Must** in the [priority matrix](03-feature-priority-matrix.md). They are never cut if Phase 1 runs late. This page shows where each one is specified, when it gets built, and how we prove it works.

| # | Client request | Feature IDs | Milestones | Web | Mobile |
|---|---|---|---|---|---|
| 1 | Text-only viva | F-VIVA-11, F-ACC-01, F-PROG-11 | M1 (policy), M5 (viva) | ✓ | ✓ (student takes it) |
| 2 | Multi-language viva | F-VIVA-10, F-PROG-11 | M1 (policy), M5 (viva), M6 (scoring) | ✓ | ✓ |
| 3 | Data security and privacy | F-PRIV-01…04, F-AUTH-*, F-VIVA-09 | M0 (foundations), M5 (consent), M7 (requests, logs, retention), M8 (audit) | ✓ | ✓ consent; requests web only |

Specs: [PRD](../prd/01-phase1-assessment-studio.md) · rules: [business-rules.md](../rules/business-rules.md) BR-37, BR-40 to BR-43, BR-46, BR-47 · design: [05-key-flows.md](../design/05-key-flows.md).

---

## 1. Text-only viva (students with speech disabilities)

**What it is.** The student types their answers instead of speaking. The questions, rubric and scoring are the same as in a voice viva, and they get extra time.

**Rules.**
- **BR-43:** text-only is available only with an approved accommodation.
- **F-ACC-01:** extra time of 25, 50 or 100%; the default is 50%.
- **Who approves:** the programme office approves accommodations. A student can ask for one through a grievance in the "Accessibility or accommodation" category (F-GRV-01).
- **Scoring:** scores come from the transcript in both modes, so a typed viva is scored the same way as a spoken one.

**Build order**

| Milestone | Work |
|---|---|
| M1 | Programme policy: allow text-only (F-PROG-11). `accommodations` table and admin screen to grant one (on/off, extra %, granted by, date). |
| M5 | Viva check stage shows a Voice / Text-only choice. Text-only is enabled only when an accommodation exists. Typed-answer box (16px, at least 110px tall), timers stretched by the extra %, no mic check, no audio agent. Same question planner (70/30 split). Answers saved per turn so a dropped connection resumes. |
| M5 (mobile) | Same flow in Expo. Keyboard-safe layout and support for the phone's built-in dictation. |
| M6 | Grading queue and evidence card show a "Text only" pill. Proof "clips" become highlighted transcript excerpts. |
| M7 | Appeals and results show the mode. Reports count accommodations per course, without naming students. |

**Tests (exit criteria)**
- A student without an accommodation cannot choose text-only, whether through the screens or by calling the API directly.
- With +50%, every per-question timer is 1.5× the voice timer.
- The same answer typed and spoken produces scores within the cross-check tolerance (BR-24). Checked against the calibration set.
- Screen-reader pass (VoiceOver and TalkBack) on the typed-viva screen.

---

## 2. Multi-language viva (avoid scoring bias)

**What it is.** The student takes the viva in a language the admin has enabled (English is always on). Questions are spoken and captioned in that language, with an English line under each caption. Faculty read both the original and the English translation.

**How it removes bias**
- **Text scoring:** scoring uses the transcript only (ADR-005), never the audio, so accent and voice don't affect the score.
- **Locked rules:** accent, grammar and fluency are never scored (F-PROG-11). Only the content is scored against the rubric.
- **Same marking model:** both Gemini models score the English translation. The original-language transcript is kept for checking, and faculty can open it.
- **Fairness check:** the calibration set includes non-English vivas. Scores are compared by language, and a gap of more than 0.5 points on average is a release blocker.

**Rules.** BR-42: the supported list is English, Hindi, Tamil, Telugu, Marathi and Bengali. The admin turns individual languages on and off.

**Build order**

| Milestone | Work |
|---|---|
| M1 | Admin language policy: enable languages per programme. Show the locked fairness rules. |
| M5 | Language picker on the check page. Gemini Live session in the chosen language. Captions with an English line underneath. Transcript stores the original text plus the English text for each turn. Language pill in the viva header. |
| M6 | Scoring prompts run on the English translation. Evidence card has an Original / English toggle. Per-language score comparison added to the calibration report. |
| M8 | Pilot checks with native speakers for each enabled language: transcription quality and translation accuracy. |

**Tests (exit criteria)**
- A viva can be completed end to end in each enabled language, on both web and mobile.
- Translation accuracy is checked by a native reviewer on 5 vivas per language.
- No score difference by language in the calibration set (more than 0.5 average fails).

**Risks.** Gemini Live quality in Indian languages may be uneven, and more languages mean more test effort. If a language fails the pilot check, it ships switched off and is not cut from the code. See [04-risks-and-dependencies.md](04-risks-and-dependencies.md).

---

## 3. Data security and privacy

**What it is.** Student data is protected by default and handled in line with India's DPDP Act 2023. Students give consent before each viva, can ask for their data, and see who has accessed it.

**Always-on protections (BR-47, not configurable)**
- **Storage:** data is stored in India (Supabase, Mumbai region) and encrypted in transit and at rest.
- **Access:** role-based access is enforced in the API and by Postgres row-level security.
- **Logging:** an append-only audit log, and a file hash and receipt for every upload.
- **AI data:** dummy data only on Gemini's free tier, and Gemini's paid tier (which doesn't train on our data) before real students use it.

**Student controls**
- **F-PRIV-01:** consent before every viva (BR-41). Recording and the face match are required. Research use is optional and off by default.
- **F-PRIV-02:** data requests (BR-46):
  - export within 72 hours
  - correction within 3 working days
  - deletion within 30 days
- **F-PRIV-03:** an access log showing who viewed a student's viva or submission, plus a privacy report for the admin.
- **F-PRIV-04:** retention (BR-37). Viva recordings are deleted 30 days after the appeal window closes, and integrity reports 180 days after grades are published, by a scheduled cleanup job.

**Build order**

| Milestone | Work |
|---|---|
| M0 | Supabase in the Mumbai region, row-level security on every table, encryption, secrets management, audit-log table, file hashing. |
| M1 | Privacy policy settings for the admin (F-PROG-11). |
| M3 | Upload receipts with a hash, virus scanning, signed storage URLs. |
| M5 | Consent screen before each viva. Identity check (F-VIVA-09) with a 3-attempt limit. |
| M7 | Data request inbox with due-date tracking, export bundle job, access log, privacy report, retention cleanup job (pg-boss cron). |
| M8 | Security test (OWASP API Top 10), penetration test, a full run-through of an export and a deletion request, audit log export. |

**Tests (exit criteria)**
- Row-level security tests: no role can read another section's or another student's data.
- Export request: the bundle is produced within 72 hours and contains every table that holds the student's data.
- Deletion removes recordings, transcripts and personal data. The audit log keeps a record with the name removed.
- The retention job deletes a recording on day 31 after the appeal window, tested by simulating the clock.

**Still to decide.** Each of these is in [07-open-questions.md](07-open-questions.md):
- Whether students get their own privacy page or send requests as grievances.
- Which service does the face match, and where the ID photo comes from.
- Whether vivas record video or audio only.
