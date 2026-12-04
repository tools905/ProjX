# M0 Mobile: Foundation

**Features:** F-AUTH-01, F-AUTH-02 (role switcher and UI gating), F-AUTH-04 (sessions, biometric re-auth).

## Screens
| Screen | Notes |
|---|---|
| Splash | Expo splash → restore the session from SecureStore → `/v1/me` |
| Login | "Continue with Google" / "Continue with Microsoft" via Supabase OAuth with `expo-auth-session` / `WebBrowser.openAuthSessionAsync`, PKCE, redirect `projx://auth/callback` |
| Not enrolled | Same copy as web |
| Web only | For admin-only users: explanation + "Open web app" |
| Role switcher | Profile tab → roles list (student/faculty/ta only). Switching swaps the tab layout group |
| Profile | Name, email, roles, notification toggle, sign out, app version, support code |

## Implementation
- Expo project in monorepo (`metro.config.js` with workspace watchFolders), dev client build for LiveKit.
- `apiClient` shared logic from `packages/shared/api` (fetch-based, works in RN).
- `MeProvider` + `Can` (same permission matrix).
- NativeWind + tokens. RN primitives in `packages/ui/native`: Button, TextField, Card, Badge, IntegrityLight, Sheet (gorhom bottom sheet), Toast, Skeleton, EmptyState.
- Push registration hook (asks permission later, see M7. Token registration logic built here).
- Sentry (`sentry-expo`), EAS Update channels per environment.

## Tasks
- [ ] M0-MOB-01 Expo app scaffold, monorepo metro config, dev client, EAS profiles
- [ ] M0-MOB-02 Tokens + NativeWind + base native components
- [ ] M0-MOB-03 Supabase OAuth (Google, Microsoft) with PKCE + SecureStore session
- [ ] M0-MOB-04 MeProvider, role-based layout groups, web-only and not-enrolled screens
- [ ] M0-MOB-05 Role switcher + profile
- [ ] M0-MOB-06 NetInfo offline banner + query persistence (MMKV)
- [ ] M0-MOB-07 Deep link config (scheme + associated domains / intent filters)
- [ ] M0-MOB-08 Sentry + EAS Update + CI (typecheck, Jest, EAS build on main)

## Tests
Jest + RNTL for login states and role routing. Maestro flow: login with a seeded student → student tabs; faculty → faculty tabs; admin → web-only.

## Acceptance criteria
- Cold start to landing in under 2.5s on a mid-range Android (warm API).
- The session survives an app restart, and sign out clears SecureStore and the query cache.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Theme tokens match the prototype (light-first cream/green, dark `#0a0a0a`/lime). Student bottom tabs: My assessments, Overview, Viva, Results. Sign-in: SSO + email one-time code.
