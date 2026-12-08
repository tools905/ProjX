# AI in ProjX: specs and improvement plan

Phase 1 uses AI in two places: **evaluation** (marking each submitted project against the faculty's frozen source of truth) and the **AI viva** (a short spoken exam on the student's own work). This folder holds the specs for both, the test plan, and the plan to make the evaluation better.

| Doc | What it covers |
|---|---|
| [evaluation-spec.md](evaluation-spec.md) | How AI evaluation works today, the rules it must keep, what is left to build, and how to test it |
| [viva-spec.md](viva-spec.md) | How the AI viva works today, the gaps against the proposal, and how to test it |
| [ideation-ai-improvement.md](ideation-ai-improvement.md) | The improvement brief, an audit of the current code against it (with file:line evidence), the top gaps, and the order to fix them |

Sources: [business-rules.md](../rules/business-rules.md) (BR-24 cross-check, BR-21 practice viva), [capstone-pilot-plan.md](../build/execution/capstone-pilot-plan.md), and the Phase 1 proposal (1 Dec 2026).

Last reviewed: 8 Dec 2026, after a full end-to-end browser test of the Phase 1 flow on localhost.
