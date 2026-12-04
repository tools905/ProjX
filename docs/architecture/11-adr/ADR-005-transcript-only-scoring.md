# ADR-005: Score the viva transcript, not the audio

**Context.** Speech models can score some accents or speaking styles lower, which is a fairness risk. Faculty also need evidence they can read.

**Decision.** The viva is scored **only on the text transcript** (Gemini Live transcription), together with the rubric and submission excerpts. Audio is kept only for 15-second proof clips and disputes.

**Consequences.**
- Removes accent and fluency bias from the scoring step, and makes evidence quotable and verifiable.
- Transcription errors can hurt a student. Faculty can play the clip, and low transcription confidence lowers the item's confidence.
- Non-verbal cues are deliberately ignored.
