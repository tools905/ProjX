# M0 Web: Foundation

**Features:** F-AUTH-01, F-AUTH-02 (role switcher and UI gating), F-AUTH-04 (sessions).

## Screens
| Route | Purpose | Key components |
|---|---|---|
| `/login` | Google + Microsoft sign-in buttons, institution logo, help link | `SsoButton`, `AuthLayout` |
| `/auth/callback` | Supabase code exchange → `/v1/me` → redirect to the landing page for the active role | — |
| `/not-enrolled` | Explains that the account has no role, with a contact admin link | `EmptyState` |
| `(app)/layout` | Header with `RoleSwitcher`, `NotificationBell` (placeholder count), `UserMenu` (sign out), side nav built from role | `AppShell`, `SideNav` |

Landing redirects: programme_admin → `/admin`, faculty/ta → `/faculty`, student → `/student`.

## Implementation
- Middleware (`middleware.ts`) refreshes the Supabase session cookie. Unauthenticated access to `(app)` redirects to `/login?next=`.
- `MeProvider` loads `/v1/me` once and exposes `roles`, `activeRole` and `can()`.
- `RoleSwitcher` posts to `/v1/me/active-role`, clears the query cache and goes to the new role's landing page.
- Design system wiring: Tailwind config reads tokens from `packages/ui/tokens`, fonts, light/dark, and the base components (Button, Input, Select, Dialog, Sheet, Toast, Table, Badge, Tabs, Skeleton, EmptyState, IntegrityLight).
- i18n: `next-intl`, `en` messages.
- Sentry + Vercel Analytics (pageviews only, no PII).

## States
- Login error (domain not allowed) → message with the allowed domains.
- API asleep (Render cold start): `/v1/health` takes more than 3 seconds → a "Waking up ProjX…" banner instead of an error.

## Tasks
- [ ] M0-WEB-01 Next.js app scaffold in monorepo, path aliases, ESLint rules from `docs/rules`
- [ ] M0-WEB-02 Tailwind + tokens + base `packages/ui` components + Storybook (or Ladle)
- [ ] M0-WEB-03 Supabase auth (Google, Microsoft), callback, middleware, sign out
- [ ] M0-WEB-04 `apiClient` + error mapping + TanStack Query provider
- [ ] M0-WEB-05 `MeProvider`, `Can`, role-based nav, landing redirects
- [ ] M0-WEB-06 RoleSwitcher
- [ ] M0-WEB-07 Error/loading/empty/forbidden templates + cold-start banner
- [ ] M0-WEB-08 i18n setup + Sentry + Playwright config with seeded-role login helper

## Tests
- Playwright: each seeded role logs in and lands on the right page. A dual-role user switches. A disallowed domain is blocked.
- Unit: `Can` renders for allowed actions and hides for denied ones (matrix-driven).

## Acceptance criteria
- Lighthouse a11y ≥ 95 on `/login`. Keyboard-only sign-in works.
- Role switching updates the nav in under 1 second without a full reload.

## Additions from the approved prototype (2 Dec 2026)
Source: [design/source/projx-prototype.html](../../design/source/projx-prototype.html). PRD: [01-phase1-assessment-studio.md](../../prd/01-phase1-assessment-studio.md).
- Tokens and shell come from the prototype: light-first (cream `#f5f3ec`, dark green sidebar `#132a1d`, green action `#23432f`/`#2f6b3e`), dark mode (`#0a0a0a`, lime `#bada55`) via a header toggle saved per user; Schibsted Grotesk + IBM Plex Mono. Sidebar 232 px becomes a 64 px bottom nav at ≤ 760 px. See [design/02](../../design/02-design-system.md).
- Sign-in: SSO button + email one-time code form (W-SH-01).
- Header: role select, theme toggle, bell menu, avatar menu, and (students) the appeals-and-grievances icon with a count.
