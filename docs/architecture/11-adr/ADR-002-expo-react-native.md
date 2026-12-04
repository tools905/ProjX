# ADR-002: Expo React Native for mobile

**Context.** Students need the full journey on phones, including a mic-based live viva, and faculty need a light grading app. The team writes TypeScript. Options considered: responsive PWA, Expo RN, Flutter.

**Decision.** **Expo (React Native) with expo-router and EAS** Build/Update, in the same monorepo.

**Consequences.**
- Shares zod schemas, types, API client and design tokens with web.
- Native audio and WebRTC through `@livekit/react-native` (needs an Expo dev client, not Expo Go). Push notifications through expo-notifications. Secure token storage.
- OTA updates for JS fixes during the pilot.
- App store review adds lead time, so internal distribution is used for the pilot.
- Admin screens stay web-only to limit scope.
