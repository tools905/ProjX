# F-EVAL link-runner engine — Live Test Plan

**Goal.** For each submitted GitHub or n8n link, run it and return one result the evaluation can use:
`{ kind: 'github'|'n8n', url, status: 'passed'|'failed'|'could_not_run', step, output, error, durationMs, summary? }`.
The work split is in docs/planning/09-work-split.md (Person A).

**Decisions (5 Dec 2026, Vatsal):**
- Student code runs only in an **E2B sandbox** (`e2b` SDK v2.x). It never runs in the API or worker process, and no ProjX secrets go into the sandbox.
- The **pass rule** for GitHub: if a test script exists, run it. Otherwise the repo passes if install and build succeed, or if start stays up for 10 s. Gemini also writes a short **functionality summary**: what the project's core features are and which of them the run showed working. It works from the README, the manifest and the run output.
- **n8n:** faculty can set an optional sample JSON on the link item. Without one, the engine POSTs `{"test":true}`. An SSRF guard allows only https and rejects private, loopback and link-local IPs.
- **Verification:** local API plus real links.

**Environment.** Local: `pnpm dev`, with `E2B_API_KEY` in `server/.env`. API calls go to http://localhost:<api port>.
**Preconditions.** An E2B account and key (the user creates these), a seeded demo (GA401), and a faculty test login.

## Inputs
| Field | Valid value | Invalid value | Expected handling |
|---|---|---|---|
| GitHub URL (Node, with tests) | a small public repo whose `npm test` passes | — | status `passed`, step `test` |
| GitHub URL (failing tests) | public repo with a failing test | — | `failed`, error holds the failing test output (tail ≤ 4 KB) |
| GitHub URL | — | `https://github.com/nope/does-not-exist` | `could_not_run`, error "repository not found or private" |
| GitHub URL (infinite start) | repo whose `npm start` never exits | — | start checked for 10 s and then killed; `passed` if still alive |
| GitHub URL (hangs on install/test) | — | test script `sleep 9999` | `failed`, error "timed out after Ns"; sandbox killed |
| n8n webhook | public test webhook returning 200 JSON | — | `passed`, output = response body (truncated) |
| n8n webhook | — | `https://localhost/webhook/x`, `http://169.254.169.254/` | `could_not_run`, "address not allowed"; no request sent |
| n8n webhook | — | URL returning 500 | `failed`, error "HTTP 500" + body tail |

## UX roadmap
| Step | Action | Expected result | Observed | Pass/Fail |
|---|---|---|---|---|
| 1 | Run the unit tests for the SSRF guard and the result-format mapper | all green | 27/27 in link-run.test.ts; whole suite 47/47 | Pass |
| 2 | Call `runLink()` locally (script) on the passing Node repo | JSON with `status:'passed'`, `durationMs` > 0, `summary` non-empty | jonschlinkert/is-number @98e8ff1: passed at test (111 passing), about 8 s; Gemini summary with 2 features marked worked (via the job) | Pass |
| 3 | Same on the failing repo | `failed`, error contains the assertion text | Fixture in a real sandbox: failed, "test failed (exit 1)", output has "sum is wrong" | Pass |
| 4 | Same on the 404 repo | `could_not_run` within 10 s, and no sandbox is created | could_not_run "Repository not found or private." in 1.4 s. A sandbox IS created (the clone runs inside it), unlike the expectation | Pass (differs) |
| 5 | Same on the hanging repo | `failed` with timeout; E2B dashboard/list shows no live sandbox afterwards | Fixture `sleep 9999`: failed "test timed out after 240 s"; Sandbox.list showed 0 alive | Pass |
| 6 | n8n valid / private IP / 500 | as in Inputs | httpbin /post → passed; /status/500 → failed "HTTP 500"; localhost and 127.0.0.1.nip.io → "Address not allowed"; plain http → "Only https"; 302 → not followed. Through the job, the faculty n8nSample was sent | Pass |
| 7 | Enqueue a pg-boss `link.run` job for a real submission | result row saved; re-running the same job does not duplicate it (idempotent) | Local throwaway Postgres + real pg-boss: first run {"ran":1}, second run {"ran":0}, 1 row | Pass |

## Edge & error cases
| Step | Action | Expected result | Observed | Pass/Fail |
|---|---|---|---|---|
| E1 | `E2B_API_KEY` unset | GitHub links give `could_not_run` with "runner not configured"; the API still boots | could_not_run "Runner not configured (no E2B_API_KEY)."; API booted, /v1/health 200 | Pass |
| E2 | Python repo (requirements.txt + pytest) | detected; `pip install` then `pytest` | pallets/markupsafe: pytest, 79 passed, 1 skipped | Pass |
| E3 | Repo with no manifest | `could_not_run`, "no runnable project found"; summary still written from the README | github/gitignore: could_not_run "No runnable project found". README summary for this case not checked live | Pass (partial) |
| E4 | Output 5 MB | stored output truncated to its tail; job succeeds | 5 MB output stored as 4026 characters, tail kept | Pass |

## Regression checks
- Submitting with a GitHub link still pins the commit and returns a receipt in under 5 s (BR-12). The engine runs async and never blocks the submission.
- The existing scoring job still runs if the link job fails or is slow.
- `pnpm lint typecheck test` stays green.

## Device / external checks for the user
- Create the E2B account and key, and set them locally (and later on Render, after you approve the deploy).
- Supply or approve a real n8n test webhook and a real student repo from Sunday's batch.

## Subfolder projects (added 5 Dec 2026)
When the root has nothing beyond install (or no project), folders up to two levels down are run. Any failure fails the repo. Real E2B sandboxes with fixture files:

| Layout | Expected | Observed | Pass/Fail |
|---|---|---|---|
| client/ (tests) + server/ (start) | passed, both shown | passed; client at test, server at start | Pass |
| server/ test fails | failed, folder named | failed "server: test failed (exit 1)" | Pass |
| bare root package.json + apps/api (Python) | runs apps/api | passed, pytest 1 passed | Pass |
| root has tests + another folder | root only | passed from root tests | Pass |
| 4 folders, one with invalid package.json | 3 run, 4th listed | passed; a could_not_run (named in error), b and c passed, "Not run: d" | Pass |
| folder name with a space | runs | passed | Pass |
| nothing runnable anywhere | could_not_run | could_not_run at detect | Pass |

Real clone rechecked after the change: is-number passed, missing repo could_not_run. Shared tests 51/51.

## Student-like samples and a real n8n (5 Dec 2026)
Sample projects with real dependencies, written into real E2B sandboxes in place of the clone.

| Sample | Observed | Pass/Fail |
|---|---|---|
| Express API with node:test | passed at test | Pass |
| Flask with pytest | passed at test | Pass |
| Vite client + Express server | passed, both stayed up | Pass |
| TypeScript type error | failed at build with TS2322 | Pass |
| Notebook only | could_not_run | Pass |
| App needing OPENAI_API_KEY | failed at start (expected limit) | Pass |
| FastAPI / Flask with no run block | first run: false pass (FastAPI). After fix: served and stayed up | Pass after fix |
| FastAPI with a missing import | failed, ModuleNotFoundError | Pass |
| Streamlit | first run: false pass. After fix: served with streamlit | Pass after fix |
| jest --watchAll | first run: timed out. After fix: passed in 11 s | Pass after fix |
| Vite 7 build only | passed; build log stored (after fix). Warns that Node 20.9.0 is older than it asks for | Pass after fix |

n8n 2.35.7 in a throwaway E2B sandbox (public URL, owner claimed first, 4 dummy workflows, killed after):

| Link | Observed |
|---|---|
| Active POST webhook | passed; reply echoed the faculty sample |
| GET-only webhook | failed, HTTP 404 "not registered for POST" (engine only POSTs) |
| Code node throws | failed, HTTP 500 |
| Not activated | failed, HTTP 404 |
| Test URL (/webhook-test/) | failed, HTTP 404 |
| Editor link (/workflow/id) | failed, HTTP 404 |

After adding the GET retry and wrong-link messages (same n8n setup, rerun):

| Link | Expected | Observed | Pass/Fail |
|---|---|---|---|
| Active POST webhook | passed | passed, faculty sample echoed | Pass |
| GET-only webhook | retried as GET with the sample as query | passed, query echoed | Pass |
| Code node throws | failed | failed, HTTP 500 | Pass |
| Not activated | could_not_run with advice | could_not_run "No active webhook at this address…" | Pass |
| Test URL | could_not_run, not called | could_not_run "n8n test URL…", 0 ms | Pass |
| Editor link | could_not_run, not called | could_not_run "link to the n8n editor…", 0 ms | Pass |

httpbin regression: 200 passed, 500 and a plain 404 still failed.

## Result summary
5 Dec 2026, local run with real E2B sandboxes. Failing, server-start, crash, large-output and timeout cases used fixture files written into a real sandbox in place of the clone.
- **Also seen:** server start stays up → passed; crash on start → failed "start exited with code 1". All migrations apply to a fresh Postgres 16. `pnpm lint typecheck test` green.
- **Not verified:** a real student's n8n workflow, a real student repo, submit → receipt through the UI (regression check), the deployed Render build. The migration is NOT applied to the hosted database.
- **Known limits:** at most 3 subfolder projects, up to two levels down, sharing 11 minutes; apps needing their own API keys or a database will fail to start or test; the default sandbox has 473 MB of memory;  a sandbox error is stored as could_not_run and not retried; n8n DNS is checked before the request but not pinned (DNS rebinding).
