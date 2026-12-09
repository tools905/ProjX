import { Inject, Injectable, Logger } from '@nestjs/common';
import { DB, type Db } from '../common/db';
import { env } from '../env';

/** JSON schema subset Gemini accepts for structured output. */
export type Schema = { type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean'; properties?: Record<string, Schema>; items?: Schema; required?: string[]; description?: string; nullable?: boolean };
export type ModelSlot = 'a' | 'b';

/** Rate limits are per model, so each model gets its own lane: at most AI_CONCURRENCY calls, starts spaced AI_MIN_GAP_MS apart. */
class Lane {
  active = 0;
  last = 0;
  waiting: (() => void)[] = [];
}

/**
 * Every AI call goes through here (docs: one AiService). Gemini with structured JSON output, per-model pacing for
 * free-tier rate limits, fast retries for flaky errors, and a log row per call (no student text stored).
 * With no GEMINI_API_KEY, `offline` is true and callers use their deterministic fallback, so the loop still runs in tests and demos.
 */
@Injectable()
export class AiService {
  private log = new Logger('AI');
  private lanes = new Map<string, Lane>();
  /** Last failure per purpose, so a caller that gives up can say why. */
  lastError = new Map<string, string>();
  constructor(@Inject(DB) private db: Db) {}

  get provider(): 'groq' | 'gemini' { return env.AI_PROVIDER ?? (env.GROQ_API_KEY ? 'groq' : 'gemini'); }
  get offline() { return this.provider === 'groq' ? !env.GROQ_API_KEY : !env.GEMINI_API_KEY; }
  model(slot: ModelSlot) {
    if (this.provider === 'groq') return slot === 'a' ? env.GROQ_MODEL_A : env.GROQ_MODEL_B;
    return slot === 'a' ? env.GEMINI_MODEL_A : env.GEMINI_MODEL_B;
  }
  /** Groq models this key can use, fetched once when a configured model turns out not to exist. */
  private groqModels: Promise<string[]> | null = null;
  private groqSwap = new Map<string, string>();
  private groqTried: Set<string> | null = null;
  private async groqPick(not: string[]): Promise<string | null> {
    this.groqModels ??= fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` }, signal: AbortSignal.timeout(10_000) })
      .then((r) => r.json() as Promise<{ data?: { id: string; active?: boolean }[] }>)
      .then((b) => (b.data ?? []).filter((m) => m.active !== false).map((m) => m.id).filter((id) => !/whisper|tts|guard|embed|vision|compound/i.test(id)))
      .catch(() => { this.groqModels = null; return []; });
    const ids = await this.groqModels;
    const prefer = [/gpt-oss-120b/, /qwen3/, /llama-4-maverick/, /llama-3\.3-70b/, /qwen.*32b/, /gpt-oss-20b/, /llama-4-scout/, /kimi/, /llama/];
    for (const re of prefer) { const id = ids.find((x) => re.test(x) && !not.includes(x)); if (id) return id; }
    return ids.find((x) => !not.includes(x)) ?? null;
  }

  /** One Groq call (OpenAI-compatible chat completions, JSON mode). The schema goes in the prompt. */
  private async groq<T>(model: string, system: string, user: string, schema: Schema, quick: boolean, maxOut: number) {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(quick ? 12_000 : 60_000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model, temperature: 0, max_tokens: maxOut, ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}), response_format: { type: 'json_object' }, // a set cap keeps each request inside the per-minute token limit
        messages: [
          { role: 'system', content: `${system}\n\nReply with one JSON object only, matching this JSON schema (use null for anything unknown):\n${JSON.stringify(schema)}` },
          { role: 'user', content: user },
        ],
      }),
    });
    const body = await r.json().catch(() => ({})) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } };
    if (!r.ok) throw Object.assign(new Error(body.error?.message ?? `Groq ${r.status}`), { status: r.status });
    const text = body.choices?.[0]?.message?.content ?? '';
    return { data: JSON.parse(text) as T, usage: { promptTokenCount: body.usage?.prompt_tokens, candidatesTokenCount: body.usage?.completion_tokens } };
  }

  private async slot<T>(model: string, fn: () => Promise<T>): Promise<T> {
    const lane = this.lanes.get(model) ?? this.lanes.set(model, new Lane()).get(model)!;
    if (lane.active >= env.AI_CONCURRENCY) await new Promise<void>((r) => lane.waiting.push(r));
    lane.active++;
    try {
      const wait = lane.last + env.AI_MIN_GAP_MS - Date.now();
      lane.last = Math.max(Date.now(), lane.last + env.AI_MIN_GAP_MS);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return await fn();
    } finally { lane.active--; lane.waiting.shift()?.(); }
  }

  /**
   * Ask for JSON matching `schema`. Temperature 0 so the same input gives the same answer as far as the model allows;
   * thinking set to minimal (the schema already structures the answer). `quick`: one try with a short timeout, for
   * things a page waits on (suggestions).
   */
  async json<T>(purpose: string, slot: ModelSlot, system: string, user: string, schema: Schema, quick = false, maxOut = 1500): Promise<T> {
    return (await this.jsonMeta<T>(purpose, slot, system, user, schema, quick, maxOut)).data;
  }

  /**
   * json(), plus which model actually answered and whether it was a fallback (not the slot's configured model).
   * Stored with every criterion score so a mark can be traced to its model (F-EVAL-14).
   */
  async jsonMeta<T>(purpose: string, slot: ModelSlot, system: string, user: string, schema: Schema, quick = false, maxOut = 1500): Promise<{ data: T; model: string; fallback: boolean }> {
    if (this.offline) throw new Error(`AI is offline (no ${this.provider === 'groq' ? 'GROQ' : 'GEMINI'}_API_KEY)`);
    let model = this.model(slot);
    model = this.groqSwap.get(model) ?? model; // remember a swap so later calls skip the dead model
    let unavailableCount = 0;
    let viaGroq = this.provider === 'groq';
    for (let attempt = 1; ; attempt++) {
      const t0 = Date.now();
      try {
        const out = await this.slot(model, async () => {
          if (viaGroq) return this.groq<T>(model, system, user, schema, quick, maxOut);
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST', signal: AbortSignal.timeout(quick ? 12_000 : 60_000),
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: 'user', parts: [{ text: user }] }],
              generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema, ...(env.AI_THINKING ? { thinkingConfig: { thinkingLevel: env.AI_THINKING } } : {}) },
            }),
          });
          const body = await r.json().catch(() => ({})) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }; error?: { message?: string } };
          if (!r.ok) throw Object.assign(new Error(body.error?.message ?? `Gemini ${r.status}`), { status: r.status });
          const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
          return { data: JSON.parse(text) as T, usage: body.usageMetadata };
        });
        await this.record(purpose, model, Date.now() - t0, true, null, out.usage?.promptTokenCount, out.usage?.candidatesTokenCount);
        return { data: out.data, model, fallback: model !== this.model(slot) };
      } catch (e) {
        const err = e as Error & { status?: number };
        this.lastError.set(purpose, `${model} attempt ${attempt}: ${err.message.slice(0, 200)}`);
        await this.record(purpose, model, Date.now() - t0, false, err.message.slice(0, 300));
        // Before the quick-call bail-out (viva questions ran in quick mode and never swapped, 9 Dec 2026). Groq retires models often: a model that doesn't exist is swapped at once for one this key can use.
        if (viaGroq && (err.status === 404 || /does not exist|decommissioned|not found/i.test(err.message))) {
          const tried = [...(this.groqTried ??= new Set()).add(model), this.model(slot === 'a' ? 'b' : 'a')]; // keep A and B different models (BR-24)
          const next = await this.groqPick(tried);
          if (next && attempt < 6) { this.log.warn(`${model} unavailable on Groq, using ${next}`); this.groqSwap.set(model, next); model = next; continue; }
        }
        if (quick) throw err;
        // "User location is not supported" is intermittent (it depends on which outgoing address the server used): retry at once.
        const location = /location is not supported/i.test(err.message);
        const quota = err.status === 429;
        const unavailable = !location && (err.status === 404 || (err.status ?? 0) >= 500 || err.name === 'TimeoutError' || /timeout|aborted/i.test(err.message));
        const down = unavailable && ++unavailableCount >= 2; // twice unavailable: stop waiting on this model
        // Gemini down and a Groq key is set: move this slot to its own Groq model, so models A and B stay two
        // different models and the cross-check (BR-24) still means something. Falling both slots back to the one
        // Gemini fallback model would have the model check itself.
        if (down && !viaGroq && env.GROQ_API_KEY) {
          const next = slot === 'a' ? env.GROQ_MODEL_A : env.GROQ_MODEL_B;
          this.log.warn(`${model} unavailable, falling back to Groq ${next} for model ${slot.toUpperCase()}`); viaGroq = true; unavailableCount = 0; model = this.groqSwap.get(next) ?? next; continue;
        }
        if (down && viaGroq && model !== env.GROQ_MODEL_FALLBACK) { this.log.warn(`${model} unavailable, falling back to ${env.GROQ_MODEL_FALLBACK}`); model = env.GROQ_MODEL_FALLBACK; continue; }
        if (down && !viaGroq && model !== env.GEMINI_MODEL_FALLBACK) { this.log.warn(`${model} unavailable, falling back to ${env.GEMINI_MODEL_FALLBACK}`); model = env.GEMINI_MODEL_FALLBACK; continue; }
        const retry = attempt < (location ? 10 : 6) && (location || quota || unavailable || !err.status || err.name === 'SyntaxError');
        if (!retry) throw err;
        // Flaky errors: try again almost at once. Quota (429): wait for the per-minute window to move on.
        const delay = quota ? 8000 * attempt : location ? 250 : 600 * attempt;
        this.log.warn(`${purpose} attempt ${attempt} failed (${err.message.slice(0, 80)}), retrying in ${delay} ms`);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  private record(purpose: string, model: string, ms: number, ok: boolean, error: string | null, tokensIn?: number, tokensOut?: number) {
    return this.db.aiCall.create({ data: { purpose, model, ms, ok, error, tokensIn, tokensOut } }).catch(() => undefined);
  }
}
