# M3 Mobile: Teams & Submission

**Features:** F-TEAM-01, F-SUB-01 to 06 (student). Faculty: tracker read + nudge (F-SUB-07). Left out: faculty team editing/import/lock (web only).

## Student screens
### Team
- Create team (name) / pending invites with Accept / Decline / invite teammates (search the section roster by name or roll number) / leave / lock countdown. A push notification for team invites deep-links here.

### Submit (stack: Files → Own parts → Review → Receipt)
- **Files**: one row per deliverable → `expo-document-picker` (multiple, copyToCacheDirectory) → validate type and size → upload with `tus-js-client` + the Supabase TUS endpoint. Per-file progress, pause/resume, retry. Uploads keep going in the foreground. If the app is backgrounded, the upload pauses and **resumes automatically** on return or reconnect (the TUS offset is saved in MMKV with the file URI).
  - Large file warning on cellular (> 20 MB: "You're on mobile data. Continue?").
  - **Repo link** option (paste URL, confirm GitHub handle).
- **Own parts**: claim list. Add claim sheet: label, file (from uploaded), locator (page range number inputs for PDF, path text for code, heading text), description.
- **Review**: summary, late warning, declaration toggle, Submit (disabled offline).
- **Receipt**: code, time, SHA-256 per file (truncated with copy and full view), "Share receipt" (native share of the receipt PDF), then a **processing stepper** live via Supabase Realtime (fallback poll every 5 seconds). On "Viva unlocked", a CTA appears and a push notification is sent.
- **Teammate claims**: review list with Confirm / Dispute (comment required).

## Faculty screens
- **Tracker** (read): filter chips (Not submitted, Late, Failed, Disputed, Viva done), list rows with status, "Nudge" swipe action and bulk select → nudge. Submission detail: files list (open in a native viewer via signed URL, PDF through `react-native-pdf`), claims, receipt.

## Offline / edge cases
- Offline: the submit button is disabled ("You need a connection to submit"), and uploads pause with a "Waiting for network" status.
- The app is killed mid-upload: on relaunch, "You have an unfinished upload. Resume?" (from MMKV).
- File picked from iCloud/Drive not downloaded yet: show "Downloading from cloud…" before upload.

## Tasks
- [ ] M3-MOB-01 Team screen (all states) + invite deep link
- [ ] M3-MOB-02 Document picker + validation + TUS uploader with persisted resume
- [ ] M3-MOB-03 Repo link
- [ ] M3-MOB-04 Claims editor sheet
- [ ] M3-MOB-05 Review + declaration + submit
- [ ] M3-MOB-06 Receipt screen + share PDF + realtime processing stepper
- [ ] M3-MOB-07 Teammate claim review
- [ ] M3-MOB-08 Faculty tracker + nudge + submission detail with PDF viewer
- [ ] M3-MOB-09 Unfinished-upload recovery on launch

## Tests
Maestro: pick fixture file → submit → receipt visible. Manual: airplane mode during 50 MB upload → resumes; kill app → recovery prompt. iOS + Android.

## Acceptance criteria
- A 50 MB upload survives two network drops and a 30-second background on both platforms.
- The receipt hash matches the web receipt and the server hash.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Team invite Accept/Decline and Leave team; upload screen shows the four live checks; part chips; declaration gates Submit.
