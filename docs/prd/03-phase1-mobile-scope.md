# 03 · Phase 1 Mobile Scope (apps/mobile, Expo React Native)

**Students:** full journey. **Faculty:** light (grading queue, evidence card, approve, appeals). **TAs:** review-only. **Programme Admin:** web only (the app shows "Use ProjX on the web for admin tasks").

Targets: iOS 15+ and Android 9+. One codebase through Expo Router, with a development build (not Expo Go) because LiveKit needs native WebRTC modules. Shared types, zod schemas and the API client come from `packages/shared`.

## Screen inventory

### Shared
| # | Screen | Features |
|---|---|---|
| M-00 | Sign in (university SSO via AuthSession, email one-time code) | AUTH-01 |
| M-01 | Role switcher (only if the user has Student + Faculty) | AUTH-02 |
| M-02 | Notifications (in-app + push) | NOTIF-01 |
| M-03 | Profile, sign out, permissions help | – |

### Student (tabs: My assessments · Overview · Viva · Results, as in the prototype's bottom nav; notifications and profile in the header)
| # | Screen | Features | Priority |
|---|---|---|---|
| M-S1 | My assessments (status chips, countdowns) | – | P0 |
| M-S2 | Assessment brief (rubric, COs, deadlines, viva rules) | SUB-01 | P0 |
| M-S3 | Team: create, invite, accept | TEAM-01 | P0 |
| M-S4 | Submit: document picker, repo URL, resumable upload | SUB-02 | P0 |
| M-S5 | Module tagging | SUB-03 | P0 |
| M-S6 | Receipt + processing status, teammate claims (confirm/dispute) | SUB-04..06 | P0 |
| M-S7 | Viva check: language, voice / text-only, camera, mic + network check, face match, consent; briefing; warm-up | VIVA-04, VIVA-09, VIVA-10, VIVA-11, PRIV-01 | P0 |
| M-S8 | Viva room (portrait: work sheet on top, examiner panel below, captions, repeat, help, leave; text-only typing box; original + English captions) | VIVA-05, VIVA-10, VIVA-11, VIVA-13 | P0 |
| M-S8b | Coding question (editor + run tests); screens under 600 px wide show "Best on a laptop" with a continue option | VIVA-12 | P1 |
| M-S9 | Viva review and submit, then complete | VIVA-06, VIVA-13 | P0 |
| M-S10 | Practice viva | VIVA-07 | P1 |
| M-S11 | Results + memo | RES-01 | P0 |
| M-S12 | Appeals and grievances: raise and track both (full-screen sheet); request text-only viva | APL-01,03, GRV-01, ACC-01 | P0 |
| M-S13 | Camera scan to PDF | SUB-02 | P2 |

### Faculty light (tabs: Grading · Appeals · Notifications · Profile)
| # | Screen | Features | Priority |
|---|---|---|---|
| M-F1 | My courses → assessments with grading progress | ASMT-01 (read) | P0 |
| M-F2 | Grading queue (red→amber→green, filters) | GRADE-01 | P0 |
| M-F3 | Evidence card (lights, scores, clip player, citations summary, split, memo) with edit score and approve | GRADE-02 | P0 |
| M-F4 | Bulk approve green cases | GRADE-03 | P1 |
| M-F5 | Publish grades (with confirmation) | GRADE-04 | P1 |
| M-F6 | Appeals inbox + resolve | APL-02 | P1 |
| M-F7 | Submission tracker (read-only) + nudge, auto-nudge status | SUB-07 | P1 |

Not on mobile for faculty: student profile and private notes (GRADE-07), accommodations (ACC-01), assessment builder, rubric builder, viva config and test mode, teams manager, calibration, reports and exports, side-by-side similarity diff (mobile shows a summary and links to the web).

## Mobile-specific requirements
- **Viva reliability:** keep the screen awake. Handle audio-session interruptions (phone call, Siri, app backgrounded) by pausing and resuming within the 3-min reconnect window. Switching between Wi-Fi and cellular reconnects without restarting the viva. Bluetooth/wired headsets are supported. Speakerphone echo cancellation is on.
- **Permissions:** request the microphone just in time with a help screen; notifications after the first submission.
- **Uploads:** background-tolerant resumable upload with a progress bar. Allowed types match the assessment config. 50 MB default limit.
- **Push:** Expo Notifications for the email-marked events in the notification matrix. Tapping opens the relevant screen.
- **Offline:** read-only cache of the brief, receipt and results. Submit and viva require a connection and say so.
- **Security:** session in SecureStore. Screenshots are not blocked (MVP).
- **Distribution:** TestFlight and Play internal testing for the pilot (EAS Build), with OTA updates through EAS Update.

## In / out of the mobile MVP
| In | Out |
|---|---|
| Full student journey, P0 faculty grading/approval | Admin features (people, imports, policies, grievance inbox, privacy and data), builders, reports |
| Push notifications | Tablet-optimised layouts (it works, but isn't tuned) |
| English UI | Offline submission queueing |
