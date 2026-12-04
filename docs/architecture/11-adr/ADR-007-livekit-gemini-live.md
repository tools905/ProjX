# ADR-007: LiveKit + Gemini Live for the AI viva

**Context.** The viva needs low-latency, two-way voice that survives weak Wi-Fi and mobile networks. Options compared in the proposal: Gemini Live alone, LiveKit + Gemini, ElevenLabs Agents, Vapi.

**Decision.** **LiveKit** (transport, turn-taking, reconnect, recording) with **Gemini Live API** as the speech-to-speech examiner, run by a LiveKit Agents worker.

**Consequences.**
- One AI provider. Free tiers cover the MVP. About ₹20–50 per 8-minute viva at scale.
- Same SDK family on web and React Native.
- We operate an agent process (Render) and handle Gemini session limits with resumption.
- Voice quality is below ElevenLabs. That's acceptable for an exam context.
