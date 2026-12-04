# Mobile Build (apps/mobile)

Expo (managed workflow + dev client, because LiveKit needs native modules), expo-router, TypeScript, NativeWind with tokens from `packages/ui`, TanStack Query (+ persisted cache via MMKV), react-hook-form + zod from `packages/shared`, Supabase JS (auth with `expo-secure-store` session storage), `@livekit/react-native` + `@livekit/react-native-webrtc`, `expo-notifications`, `expo-document-picker`, `tus-js-client`. Builds via EAS (development / preview / production). OTA via EAS Update.

## Scope by role (Phase 1)
| Role | On mobile |
|---|---|
| Student | **Everything**: assessments, brief, team, submit (files + repo), claims & reviews, receipt, viva (practice + real), results, appeal, notifications |
| Faculty | **Light**: My courses, assessment tracker (read + nudge), **grading queue**, evidence card (scores, clips, transcript), approve / approve & next / bulk approve green, appeals (read + respond), notifications |
| TA | Faculty light, read-only (no approve) |
| Programme Admin | **Not on mobile**. Signing in with only an admin role shows a "Use ProjX on the web" screen with a link |

Left out on mobile (web only): programme setup, roster import, assessment builder and rubric editing, viva test mode, integrity compare view (a summary is shown instead), calibration, reports, audit, admin integrity trends, notification-preference matrix (a simpler toggle list is provided).

## Route map (expo-router)
```
app/
  (auth)/login.tsx  callback.tsx  not-enrolled.tsx  web-only.tsx
  (student)/_layout.tsx (tabs: Assessments · Notifications · Profile)
    index.tsx  assessments/[id]/index.tsx  team.tsx  submit/  receipt/[code].tsx
    viva/{lobby,consent,check,room,done}.tsx  results.tsx  appeal.tsx
  (faculty)/_layout.tsx (tabs: Courses · Queue · Notifications · Profile)
    index.tsx  courses/[id].tsx  assessments/[id]/tracker.tsx  queue.tsx
    scorecards/[id].tsx  appeals/[id].tsx
```

## Cross-cutting mobile concerns
- **Offline / weak network**: NetInfo banner. Queries persisted so the last data shows offline (with a "last updated" note). Mutations are **not** queued offline for grading or submission (to avoid surprising results). They are disabled with an explanation. Uploads use TUS and resume on reconnect, even after the app is backgrounded briefly.
- **Permissions**: microphone (viva only, asked at the device-check step with a plain explanation first). Notifications asked after first sign-in with a value-first prompt. Files through the system picker (no broad storage permission).
- **Push**: Expo push token registered at `/v1/me/push-tokens`. Notification tap deep-links via `data.link` (e.g. `projx://student/assessments/123/viva`). Android channels: `deadlines`, `viva`, `grades`, `grading`.
- **Deep links / universal links**: `projx://` + `https://app.projx…/` associated domains, for email links opening the app.
- **Security**: tokens in SecureStore. Screenshot blocking (`expo-screen-capture`) on the viva room and evidence card. Jailbreak/root detection not in MVP.
- **Accessibility**: 44pt targets, dynamic type, VoiceOver/TalkBack labels, reduced motion.

One file per milestone: M0 to M8.
