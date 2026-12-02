# ADR-006: Two Gemini models cross-check each score

**Context.** A single LLM's scores vary from run to run. Faculty time should go to genuinely uncertain cases.

**Decision.** Score independently with **Gemini 3.5 Flash** and **Gemini 3.1 Pro**. A difference of more than 1 point on any rubric criterion flags the scorecard red. Otherwise the draft is the mean of the two, rounded to the criterion step (BR-24).

**Consequences.**
- Consistency improves, and disagreement becomes a useful risk signal for the queue.
- About ₹5–8 per student at paid rates. Two calls, run in parallel, so latency doesn't double.
- The disagreement rate is monitored (doc 10).
