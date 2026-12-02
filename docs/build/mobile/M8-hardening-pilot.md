# M8 Mobile: Hardening & Pilot

## Tasks
- [ ] M8-MOB-01 Device matrix testing: iPhone SE-size + Pro Max, iOS latest and latest-1. Android 10, 12, 14 on low/mid/high devices (include a 3 GB RAM device)
- [ ] M8-MOB-02 Performance: JS bundle size budget, Hermes on, FlashList for long lists, startup < 2.5s, viva room memory stable over 10 minutes (no leaks: profile with Flipper/Android Studio)
- [ ] M8-MOB-03 Accessibility pass: VoiceOver/TalkBack on submit, viva, results, evidence card. Dynamic type at max. Contrast
- [ ] M8-MOB-04 Security: SecureStore only for tokens, no PII in logs, screen-capture block verified, certificate pinning considered (documented decision), ATS on
- [ ] M8-MOB-05 Crash and error monitoring: Sentry release + dist tied to EAS build. Source maps uploaded
- [ ] M8-MOB-06 OTA policy: EAS Update only for JS fixes, a new native build for native changes, runtime version policy `appVersion`
- [ ] M8-MOB-07 Store readiness (for pilot use TestFlight + Play internal testing): icons, splash, privacy manifest (iOS), data safety form (Android), mic usage strings, privacy policy URL
- [ ] M8-MOB-08 Battery and data usage check for a full viva (target < 15 MB data, < 5% battery for 8 minutes)
- [ ] M8-MOB-09 Force-update gate: `/v1/health` returns `minAppVersion`. Older builds show an update screen
- [ ] M8-MOB-10 Pilot feedback: in-app "Send feedback" (shake or profile) with screenshot attachment (screen-capture blocked screens excluded)
- [ ] M8-MOB-11 Maestro regression suite in CI on EAS (student full flow with stub viva agent; faculty queue approve)

## Exit criteria
- The Maestro suite is green on both platforms. The viva test matrix (M5) passes on 4 devices.
- No crash in a 2-day internal pilot with 20 testers (crash-free sessions ≥ 99.5%).
