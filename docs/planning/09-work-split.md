# ProjX: work split before Sunday's submissions

As of 5 Dec 2026 · Ananya · Shared doc: https://claude.ai/artifact/7J97UEF3WQLBZGs24V14k3

## Summary

Ananya owns bugs and UX, the faculty-override learning loop, re-evaluation, and testing. Person A owns one thing: the engine that runs submitted GitHub and n8n links. Ananya plugs the engine's results into the marks and the UI and tests it with real links. Sunday's first 10–15 student projects need a manually tested build, so bugs come first.

| Area | Owner | Due |
| --- | --- | --- |
| Bugs, UX simplification, upload limit, deploy and share link | Ananya | Sat 5 Dec, evening |
| Faculty-override feedback loop | Ananya | Sat 5 Dec, evening |
| Re-evaluation with a comment | Ananya | Sat 5 Dec, evening |
| GitHub/n8n: engine that runs links | Person A | Sun 6 Dec, before submissions |
| GitHub/n8n: results in rubric comments and UI, and testing | Ananya | Sun 6 Dec, before submissions |

## Ananya: bugs and UX

Goal: a build the team can test by hand on Saturday evening, ready for Sunday's submissions.

- [ ] Raise the file upload limit from 50 MB to 200 MB (per file and per submission; check the Render and storage limits too)
- [ ] Deploy the latest commits to Render and confirm the demo data loads (GA401, Gen AI Batch 4)
- [ ] Cut clicks in the faculty flow: create from documents → rubric → publish in as few steps as possible
- [ ] Simplify the faculty Settings → Course outcomes page
- [ ] Check the student flow end to end: notification → form team → upload one file → submit → result
- [ ] Fix bugs found in the demo and in manual testing (keep a running list in this doc)
- [ ] Share the deployed ProjX link with the Deloitte team for testing
- [ ] Rotate the Groq key and the Gmail app password (both were shared in screenshots or chat)

## Ananya: learning loop and re-evaluation

**Faculty-override feedback loop.** Today only upheld grievances become clarifications for the AI. Faculty mark changes (up or down) should feed the same loop.

- [ ] When faculty change a mark with a reason, save it as a clarification on that criterion (new source-of-truth version), like an upheld grievance
- [ ] Pass recent faculty overrides to the AI as calibration examples (criterion, AI mark, faculty mark, reason)
- [ ] Show them in the programme admin's Learning loop view and its Excel export
- [ ] Decide when to re-mark other projects after an override (all unpublished, or only on request)

**Re-evaluation with a comment.** Faculty re-score one project with a note, as they do in Claude today.

- [ ] "Re-evaluate" button in the results drawer with a comment box
- [ ] The comment reaches the AI for that run only; the old and new marks are both kept

## Person A: GitHub/n8n engine (running links)

- [x] Clone a submitted GitHub repo in a sandbox, install and run its tests or start command, with a time limit
- [x] Call a submitted n8n webhook or workflow link with a sample input and record the response
- [x] Return one result per link: passed / failed / could not run, with the error or output, for Ananya's half to use

Built on branch `feat/F-EVAL-link-runner`, not deployed. Result format: `packages/shared/src/link-run.ts`. Read results with `LinkRunService.results(submissionId, version)`. n8n sample input: `config.n8nSample` on the link item. Live results: `docs/testing/features/2026-12-05-link-runner-engine.md`.

## GitHub and n8n link evaluation: who does which half

The app should run or test submitted links, not just read them. If a link fails, the AI says so in its rubric comments instead of guessing.

| Step | Owner | Hands off |
| --- | --- | --- |
| Engine: run the repo or call the n8n link; record pass, fail or could not run, plus output | Person A | A result per link: status, output, error |
| Add that result to what the AI reads, with an instruction to mark only on what ran | Ananya | Prompt and source-of-truth change |
| Rubric comments say "Link failed: <error>" where it matters | Ananya | Shown to faculty and students |
| Results drawer shows each link's status and output | Ananya | UI |
| Test with real links: a project from Sunday's batch, or the one Samanvay shares | Ananya | Pass/fail list in this doc |

Agree the result format first (status, output, error, time taken), so both halves can be built at the same time.

## Deferred and open

- CO/PO tracking stays provisional until the university confirms they track it under NEP.
- Rate negotiation: Anmol thinks it shouldn't apply to industry experts; Sakshi makes the final call.
- Open question: should a faculty override re-mark other projects automatically, or only when faculty ask?
