# M4–M6 Simple journey, AI viva and AI evaluation: execution plan (draft, 2 Dec 2026)

The product in one line: **faculty configure what to examine; the AI runs the viva and drafts the evaluation from that configuration; faculty approve.**

Scope: web + server. Order: finish and commit M3 first (Playwright on a rebuilt web server), then this plan.

## Decisions (Q&A with Ananya)

| Topic | Decision |
|---|---|
| Student UX | **My projects** list → **one page per project** that walks through **Team → Submit → Checks → Viva → Result**. Only the current step is open; finished steps collapse to a tick with a one-line summary (receipt, team). Replaces the separate brief / submit / receipt pages (old URLs redirect) |
| Faculty viva setup | Builder step 3 "Viva" in plain sections: **Examiner brief** (free text: anything about the project or their agenda) · **Topics to probe** (name, weight, linked rubric criterion) · **Must-ask questions** (asked word for word) · **Difficulty** (gentle / standard / tough) + **follow-ups on vague answers** (on/off) · length (5/6/8 min, hard stop) + number of questions · camera on/off · **Try the viva yourself** on a sample file. Advanced bits folded away |
| AI assistant (chat) | **Later.** Not in this round |
| AI provider | Gemini **free key, seeded demo data only** (`GEMINI_API_KEY` in `server/.env.local`). Switch to a paid key before any real student data (CLAUDE.md #6). All Gemini calls go through one `AiService` so tests use a fake examiner |
| Viva | **Voice, browser-direct**: Gemini Live from the browser using a short-lived token minted by our API (no LiveKit server). Text-only mode for accommodations (BR-43). Live transcript saved per turn. **Hard stop at the configured length** (Ananya, 2 Dec). Reconnect within 3 min; >2 drops = Interrupted (BR-20). LiveKit/mobile later |
| What the AI reads | Text extracted from PDF / DOCX / PPTX and the repo's README + main code files at the pinned commit, plus each student's claimed parts. The viva targets 70% own parts / 30% whole project for teams |
| Integrity | **Basic checks before the viva unlocks**: intra-batch similarity (shingling/MinHash, starter files excluded, BR-08) and citation check (Crossref/OpenAlex). Traffic light per policy (BR-13). Students see only "Checks done" |
| Evaluation | From the **submission text + viva transcript only** (BR-23). Score each rubric criterion with quoted evidence, guided by the faculty's topics and rubric links. **Two models cross-check** (Flash + Pro); >1 point gap on any criterion → red, else mean (BR-24). Draft feedback memo |
| Grading | Per assessment **queue sorted red → amber → green** + **evidence card**: score per criterion with quotes, edit, Approve; bulk approve greens; **Publish**. Students see nothing before publish (BR-02) |

## Build order (each one end to end → Playwright → commit)

| # | Feature | Server | Web | Playwright check |
|---|---|---|---|---|
| 0 | Finish M3 | — | — | M3 suite + M0–M2 green on a fresh build → commit |
| 1 | Student project page | One `GET /v1/student/projects/:id` with the step state | `/student` = My projects; `/student/projects/[id]` stepper (team, submit, receipt, claims inline) | A student goes team → submit on one page; finished steps collapse |
| 2 | Viva setup | Viva config v2 (brief, topics↔criteria, must-ask, difficulty, follow-ups) with Zod; locked after first viva | Builder step 3 rewritten | Faculty adds 2 topics + 1 must-ask; publish blocked if topic weights ≠ 100 |
| 3 | Text extraction | pg-boss `extract` job: PDF/DOCX/PPTX + repo files → chunks | — | Fixture PDF text appears in the dossier |
| 4 | Basic integrity | `similarity` + `citations` jobs; light per policy; viva unlocks when done | "Checks" step shows done | Two near-identical fixtures flagged; fake DOI flagged |
| 5 | AI examiner | `AiService` (Gemini + fake); examiner prompt from config + dossier; question plan | — | Fake examiner: must-ask questions appear first |
| 6 | Voice viva | Token endpoint, session state, transcript turns, hard stop, reconnect rules | Consent + mic check → viva screen (captions, time left, repeat, leave/rejoin) → done (no scores) | Text-mode viva with the fake examiner ends exactly at the limit; transcript saved |
| 7 | Try the viva (faculty) | Same engine on a sample file, nothing saved to grades | Button in step 3 | Faculty test run shows the planned questions |
| 8 | AI evaluation | `evaluate` job: two models, evidence, red/amber/green, memo | — | Fake models 2 points apart → red |
| 9 | Grading queue + publish | Queue, evidence card, edit with audit, approve, bulk approve green, publish | `/faculty/assessments/[id]/grading` | Approve + publish; student sees result only after publish |
| 10 | Student result | Result step with scores + memo after publish | Result step | Before publish: "Being reviewed"; after: scores |

Every endpoint: Zod + role/scope guard; every grade/rubric/viva-config change audited. Heavy work as idempotent pg-boss jobs. Done when all checks pass plus earlier suites and `pnpm lint typecheck test` is green.

## Open points to confirm while building
- The browser-direct Gemini Live token flow on a free key (ephemeral tokens may need the paid tier). Fallback: relay audio through our API over WebSocket.
- Face match (BR-40) and multi-language translation (BR-42) are **not** in this round unless you say so.
