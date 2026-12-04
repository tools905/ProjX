# M7 Mobile: Results, Appeals & Notifications

**Features:** F-RES-01, F-APL-01, F-APL-03 (student), F-APL-02 (faculty, see M6), F-NOTIF-01 (incl. Expo push), F-NOTIF-02 (simple email toggles). Left out: publish grades action (faculty use web; a "Publish on web" hint appears when everything is approved), reports, LMS export, audit (all web).

## Student
- **Results**: total + grade header, per-criterion cards (points, level descriptor, faculty comment), feedback memo, late penalty, badge (shareable image via native share, if awarded), visibility-conditional integrity info. CTA "Raise appeal (N days left)" or appeal status.
- **Appeal**: criteria multi-select, reason (min 50 chars with counter), attach (document picker, optional), submit. Status timeline with push update when answered.
- Before publish: "Results not yet published" with what happens next.

## Notifications (all mobile roles)
- **Push**: ask permission after first sign-in with a value-first screen ("Get your viva unlock and grade alerts"). Register the token. Handle foreground (in-app toast), background and killed-state taps → deep link from `data.link`.
- Android channels: `deadlines` (high), `viva` (high), `grades` (default), `grading` (default).
- **Notifications tab**: list with unread dots, mark all read, Realtime updates, pull-to-refresh, deep-link on tap. App icon badge count = unread.
- **Settings**: per-category push toggles (Deadlines, Viva, Grades, Team, Grading). Mandatory notices can't be turned off.

## Tasks
- [ ] M7-MOB-01 Student results screen + badge share
- [ ] M7-MOB-02 Appeal form + attachment + status timeline
- [ ] M7-MOB-03 Push permission priming + token registration + refresh on token change
- [ ] M7-MOB-04 Notification handlers (foreground/background/killed) + deep-link router
- [ ] M7-MOB-05 Android channels + iOS badge count
- [ ] M7-MOB-06 Notifications tab with Realtime
- [ ] M7-MOB-07 Push category toggles (maps to `/v1/me/notification-prefs`)

## Tests
Manual push matrix (iOS/Android × foreground/background/killed) using the Expo push tool and real server events. Maestro: results → appeal submit.

## Acceptance criteria
- A "Grades published" push arrives within 1 minute and opens the results screen directly from a killed app.
- The student can't open the appeal form after the window closes (server and UI both enforce it).

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Appeals and grievances as one full-screen sheet from the header icon (F-APL-01/03, F-GRV-01): raise either, track with the 3-step tracker, add evidence/details, withdraw. Appeal asks for the requested grade.
