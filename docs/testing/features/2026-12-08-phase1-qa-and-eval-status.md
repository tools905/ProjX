# Phase 1 QA, viva fixes and AI evaluation work: status (8 Dec 2026)

Covers the bug testing and the AI evaluation work from `docs/ai/` (viva-spec.md, evaluation-spec.md, ideation-ai-improvement.md). Nothing here is pushed or merged yet.

## Branches

Both are pushed to origin; neither is merged.

| Branch | Based on | Commits |
|---|---|---|
| `fix/F-QA-phase1-merge-check` | `main` | F-QA-01 demo-login check and e2e harness; F-VIVA-04 viva fixes; this doc |
| `feat/F-EVAL-11-14-ai-evaluation` | `fix/F-QA-phase1-merge-check` | One commit per gap, below |

| Feature ID | Gap (ideation-ai-improvement.md) | What it does | State |
|---|---|---|---|
| F-EVAL-11 | #3 | Model, prompt version and fallback stored on each criterion score | Unit tests pass; checked in-process |
| F-EVAL-12 | #11 | Prompt-injection check; `INJECTION_ATTEMPT` flag forces faculty review | Unit tests pass; checked in-process |
| F-EVAL-13 | #10, #14 | Unreadable and shortened files flagged instead of silently zeroed | Unit tests pass; checked in-process |
| F-EVAL-14 | #16 | `pnpm --filter @projx/server eval:report`: QWK, Spearman and MAE against faculty marks | Unit tests pass; no real golden set yet |

These were first numbered F-EVAL-08 to 11, which `main` already uses. They were renumbered and rebased onto the fix branch on 8 Dec 2026. Open the eval PR after the fix PR, or base it on the fix branch.

The eval branch adds two migrations (`20261208120000_score_provenance`, `20261208130000_evaluation_flags`). Both only add nullable columns, so existing rows are unchanged, and they are reversible by dropping those columns. Both are applied to the dev DB only.

## What `fix/F-QA-phase1-merge-check` changes

- **Login (F-QA-01):** an unregistered demo-domain email gets "isn't registered" straight away. New `POST /v1/auth/demo/check`, which answers for demo domains only and is throttled.
- **Small UI fixes:** "1 student added" instead of "1 students"; aria-labels on the viva settings selects.
- **E2E harness:** API and web ports come from env (`NEXT_PUBLIC_API_URL`, `E2E_BASE_URL`). Specs updated for the weightage rubric, the removed own-work tick box and course scope.
- **Viva (F-VIVA-04):**
  - Answers typed while the previous one was sending were lost and scored as "(no answer)". Fixed.
  - The viva card stayed blank for 15 s or more after submitting. Questions are now written by a `viva.questions` job, not inside the page request.
  - Opening a session, and its email, happen only once, even with requests at the same time.
  - A failed email or questions job is retried by `viva.tick`.
  - Questions are generated once per session, even if the job and Start race.

## Covered (observed, 8 Dec 2026)

| Check | Result |
|---|---|
| `pnpm lint typecheck test`, build | Pass (82 tests) |
| e2e `m0-foundation` (login, roles, mailbox, sign out) | Pass, after clearing a corrupt `client/.next` cache |
| e2e viva: card appears right after submit, practice mode, real viva with all 4 typed answers saved | Pass |
| `viva.questions` job | Ran in 5 s; viva scored (3.5 / 10) |
| `/code-review` (high) | 2 important findings, both fixed on this branch |
| `/security-review` | No findings |
| Eval branches: provenance, injection flag, coverage flags | Checked by running `runProject` in-process on a test evaluation |

## Pending

### Blocked: needs the dev DB
- **E2E "faculty see the viva, the integrity checks, and can change the viva mark"** fails, and the 3 tests after it don't run.
  - The `eval.auto` job failed with `EMAXCONNSESSION` (pool_size 30) and is stuck as active.
  - It was not picked up by the local API. Another worker on the shared dev DB took it: Render or a teammate.
  - The evaluation code is not changed on this branch.
  - Unverified: whether `workers: 3` on `viva.questions` adds DB connections.
  - **To unblock:** stop the other worker, then re-run `phase1-viva-integrity.spec.ts` (about 12 minutes).
- **That other worker** runs older code on Groq with the same model for A and B, so the two-model cross-check means nothing there.

### Not started or not fixed
- Reports download (NBA/NAAC/LMS) times out in the viva e2e. Not investigated.
- Full e2e suite not re-run since the fixes. Last full run: 18 passed, 7 failed (UI drift).
- Real-microphone viva scenarios 1–9 (viva-spec §4.2). Needs a person at a laptop.
- Missing viva unit tests listed in viva-spec §4.1.
- The answer timer can go negative if auto-submit fails. This was already the case before these changes.

### Known weak spots (from code review, left as they are)
- The m1 and dashboard course-count tests compare against the API's own course list, so they catch little.
- `/v1/auth/demo/check` lets anyone test whether a demo-domain address has an account. Demo accounts are listed on the login page anyway.
- The e2e cookie domain is hard-coded to `localhost`.

### Waiting on decisions
- What "We are not building our own Google Meet" means for viva scope. Until then, viva work is limited to bug fixes.
- Team declaration flow: the m3 re-tick test still expects the old tick box, and the "Please confirm again" email is misleading.
- #12 copying penalty: move it to a faculty-applied flag? Needs the client's decision.
- Who supplies the golden set (20–30 projects marked by 2 faculty), using `docs/ai/golden-set-template.csv`.
- LiveKit stays out until real audio is tested.

## How to run locally

Ports 3000, 3001, 4000 and 4100 are in use by other projects, so these commands use 3310 and 4310.

```bash
cd server && API_PORT=4310 WEB_ORIGIN=http://localhost:3310 pnpm dev
cd client && NEXT_PUBLIC_API_URL=http://localhost:4310 pnpm exec next dev -p 3310
cd client && E2E_BASE_URL=http://localhost:3310 NEXT_PUBLIC_API_URL=http://localhost:4310 pnpm exec playwright test
```

If the web pages load but nothing responds to clicks, delete `client/.next` and restart the web server.
