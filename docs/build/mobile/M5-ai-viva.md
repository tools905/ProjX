# M5 Mobile: AI Viva on Mobile

**Features:** F-VIVA-03 to 08 (student). Left out: faculty test mode (web only). Faculty can grant retakes from the tracker detail.

## Why mobile matters here
Many students will take the viva on their phones. It must work on a mid-range Android over 4G or patchy Wi-Fi.

## Flow (stack, gestures disabled during the live viva)
1. **Lobby**: eligibility, deadline, attempts, practice CTA, tips ("quiet place, earphones, keep the app open").
2. **Consent**: the same versioned copy as web, scrollable, the agree button turns on after scrolling to the end.
3. **Device check**:
   - Explain first, then ask for **microphone permission** (`expo-av` / `Audio.requestPermissionsAsync`). If denied: show steps + "Open Settings" (`Linking.openSettings()`).
   - Level meter + record/playback 3-second test.
   - Audio route: detect wired/Bluetooth headset. Warn about Bluetooth latency. Speaker fallback uses echo cancellation (WebRTC AEC on).
   - Network test (LiveKit connection quality). Warn on poor connections. Suggest Wi-Fi.
   - Battery < 15% warning. Do Not Disturb suggestion.
4. **Warm-up** (unscored badge).
5. **Room** (portrait-first, mobile split screen):
   - Top: agent speaking indicator, timer, connection quality dot.
   - Middle: **swipeable two-panel view**: [Live transcript] ⇄ [My work] (the PDF/code viewer jumps to the referenced chunk when a new question arrives, with a "Question refers to p.12" chip).
   - Bottom bar: Mute (with confirm), Repeat question, End viva.
   - `expo-keep-awake` active. Screen capture blocked. iOS audio session set to `playAndRecord` + `allowBluetooth`. Android foreground service so audio continues if the screen locks.
6. **Interruptions**:
   - Incoming phone call / audio focus lost → pause the mic, send a `interrupted` event, show "Viva paused by a call". After the call, resume (same room, or `/resume` if dropped).
   - App backgrounded → a local notification "Return to ProjX to continue your viva". The connection is kept for up to 30 seconds (Android foreground service; iOS background audio mode), then a resume flow.
   - Network drop → "Reconnecting…" (LiveKit auto) → after 30 seconds call `/resume` → continue. After 3 minutes, or on a third drop → Interrupted state with an explanation that faculty can grant a retake (BR-20).
7. **Done**: completion screen, no scores. Practice mode variant with "not scored" banner and a downloadable transcript.

## Tech
- `@livekit/react-native`, `registerGlobals()`, audio-only. Data channel messages for question IDs and repeat requests. Transcript via LiveKit text streams.
- Same `useVivaSession` state machine as web from `packages/shared/viva` (platform-agnostic reducer), with mobile adapters for permissions, audio session and app state.
- Expo config plugins: `@livekit/react-native-expo-plugin`, `@config-plugins/react-native-webrtc`. iOS `UIBackgroundModes: audio`, `NSMicrophoneUsageDescription` ("ProjX uses the microphone for your AI viva."). Android `RECORD_AUDIO`, `FOREGROUND_SERVICE_MICROPHONE`, `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH_CONNECT`.

## Tasks
- [ ] M5-MOB-01 Dev client with LiveKit + WebRTC config plugins on iOS + Android
- [ ] M5-MOB-02 Lobby + consent (scroll-to-agree)
- [ ] M5-MOB-03 Device check: permission flow, level meter, playback test, headset detection, network + battery checks
- [ ] M5-MOB-04 Shared viva state machine + mobile adapters (AppState, audio focus, NetInfo)
- [ ] M5-MOB-05 Room UI: swipe panels, transcript, document jump, controls
- [ ] M5-MOB-06 Keep-awake, screen-capture block, audio session config, Android foreground service
- [ ] M5-MOB-07 Interruption handling: calls, backgrounding (local notification), network drop → resume
- [ ] M5-MOB-08 Done screen + practice variant + transcript share
- [ ] M5-MOB-09 Faculty grant-retake action in tracker detail

## Test matrix (manual, recorded in the pilot checklist)
| Case | iPhone (iOS latest-1) | Android mid-range (Android 12+) |
|---|---|---|
| Full 6-min viva on Wi-Fi | ✓ | ✓ |
| 4G with throttle, packet loss 5% | ✓ | ✓ |
| Airplane mode 20s mid-answer | resumes | resumes |
| Incoming call | pauses + resumes | pauses + resumes |
| Background 20s / 60s | continues / resume flow | continues / resume flow |
| Bluetooth earbuds | ✓ | ✓ |
| Mic denied then granted via Settings | ✓ | ✓ |

## Acceptance criteria
- All matrix cases pass, with no lost transcript turns.
- First-time device check to live viva in under 2 minutes.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Device check adds **camera permission** and the **identity check** (face match, F-VIVA-09) and the **language** and **Voice / Text only** choices (F-VIVA-10/11).
- Text-only: keyboard-safe typing box with word count; extra time on the countdown.
- Captions show the original language with an English line; Repeat count, Help (pauses timer), Leave/rejoin; review and submit with honesty checkbox (F-VIVA-13).
- Coding question (F-VIVA-12, P1): editor on screens ≥ 600 px; smaller screens show "Best on a laptop" with continue.
