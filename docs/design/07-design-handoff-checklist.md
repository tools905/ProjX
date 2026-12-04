# Design handoff checklist

Run this checklist for each screen ID before the build milestone that needs it. Phase 1 milestones run M0–M8. Screens for a milestone must be **Designed** before that milestone starts.

## Before the artifact is accepted
- [ ] Artifact link and approved version recorded in `source/artifact-link.md` (design approval = Day 0)
- [ ] Exported tokens match `02-design-system.md`, or the differences are agreed and the doc is updated
- [ ] Every screen in `04-screen-inventory.md` is either covered or explicitly deferred

## For each screen
- [ ] Follows the closest pattern in the house design language (as in the approved prototype, `source/projx-prototype.html`)
- [ ] One lime primary action, and it says what happens next
- [ ] Only weights 400 and 600, sentence case, eyebrows uppercase
- [ ] Hairline borders, correct radius, no shadows or gradients
- [ ] Every status shown as a pill with a word. Integrity lights show the word, the number and the triggering rule
- [ ] IDs, scores, hashes and timestamps in IBM Plex Mono
- [ ] Source or "who and when" shown for each fact and AI output. AI drafts labelled
- [ ] Students never see scores or flags before publishing. Staff-only content labelled
- [ ] All states designed: loading, empty, error, offline (mobile), plus the screen-specific ones
- [ ] Disabled actions explain why
- [ ] Web breakpoints (1280 / 1024 / 768) and the mobile layout where the screen is on mobile
- [ ] Focus states, keyboard path, contrast checked, touch targets ≥ 44
- [ ] Copy is plain and formal, with Indian sample data and no lorem ipsum
- [ ] Lucide icons at stroke 1.75
- [ ] Feature IDs linked, and the screen status in the inventory set to **Designed**

## Components
- [ ] New components added to the `02-design-system.md` table with variants and states
- [ ] Web and native counterparts specified, or the screen is marked web-only
