# ProjX design overview

**Status:** Design received (2 Dec 2026). The client-approved clickable prototype is [`source/projx-prototype.html`](source/projx-prototype.html) ([artifact link](source/artifact-link.md)). It is the source of truth for look, screens and flows; the files below are written from it.

**Look:** light-first: cream background `#f5f3ec`, dark green sidebar `#132a1d`, one green action colour (`#23432f` buttons, `#2f6b3e` text). Dark mode is the Deloitte Provenance palette (`#0a0a0a`, lime `#bada55`). Fonts: Schibsted Grotesk and IBM Plex Mono.
**Platforms:** Web (Next.js) for all roles. Mobile (Expo React Native) gives students the full set of screens and faculty a lighter set (grading queue and approve). Programme Admin uses the web app only.

## Files

| File | What it covers |
|---|---|
| [01-design-principles.md](01-design-principles.md) | Principles that apply to every screen |
| [02-design-system.md](02-design-system.md) | Tokens (colour, type, spacing, radius, elevation, integrity lights), plus the component list |
| [03-information-architecture.md](03-information-architecture.md) | Sitemaps and navigation for each role and platform |
| [04-screen-inventory.md](04-screen-inventory.md) | Every screen, with its purpose, key elements, states and feature IDs |
| [05-key-flows.md](05-key-flows.md) | Sign-in, teams, submission, viva (voice, text-only, coding; check stage, languages), grading queue, appeals, grievances, accommodations, data requests, roster import |
| [06-accessibility-and-responsive.md](06-accessibility-and-responsive.md) | Accessibility (WCAG 2.1 AA), breakpoints and mobile adaptation |
| [07-design-handoff-checklist.md](07-design-handoff-checklist.md) | Checks before a screen goes to build |
| `source/` | The approved prototype (`projx-prototype.html`) and its link (`artifact-link.md`) |

## What is in `source/`

```
design/source/
  artifact-link.md        # URL of the shared artifact, version and approval
  projx-prototype.html    # the approved clickable prototype (source of truth)
  # optional later: web/<role>/<screen-id>.png exports, tokens.json (must match 02-design-system.md)
```
Screen IDs come from `04-screen-inventory.md` (for example `W-FAC-07`), and every screen there is marked **Designed**. Tokens in `02-design-system.md` are copied from the prototype's CSS. Design approval (Day 0 of the build plan) happened on 2 Dec 2026.

## Feature ID areas
AUTH (login and roles), PROG (programme setup), ASMT (assessment setup), RUB (rubrics), TEAM (teams), SUB (submission), INT (integrity checks), VIVA (AI viva), SCORE (draft scorecard), GRADE (grading and publishing), RES (results), APL (appeals), RPT (reports), NOTIF (notifications), and from the prototype: ACC (accommodations), GRV (grievances), PRIV (privacy and data).
