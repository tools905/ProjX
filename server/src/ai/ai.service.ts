import { Inject, Injectable, Logger } from '@nestjs/common';
import { DB, type Db } from '../common/db';
import { env } from '../env';

/** JSON schema subset Gemini accepts for structured output. */
export type Schema = { type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean'; properties?: Record<string, Schema>; items?: Schema; required?: string[]; description?: string; nullable?: boolean };
export type ModelSlot = 'a' | 'b';

/**
 * Every AI call goes through here (docs: one AiService). Gemini with structured JSON output, a small concurrency limit
 * and spacing for free-tier rate limits, retries with backoff, and a log row per call (no student text stored).
 * With no GEMINI_API_KEY, `offline` is true and callers use their deterministic fallback, so the loop still runs in tests and demos.
 */
@Injectable()
export class AiService {
  private log = new Logger('AI');
  private active = 0;
  private queue: (() => void)[] = [];
  private last = 0;
  constructor(@Inject(DB) private db: Db) {}

  get offline() { return !env.GEMINI_API_KEY; }
  model(slot: ModelSlot) { return slot === 'a' ? env.GEMINI_MODEL_A : env.GEMINI_MODEL_B; }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= env.AI_CONCURRENCY) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      const wait = this.last + env.AI_MIN_GAP_MS - Date.now();
      this.last = Math.max(Date.now(), this.last + env.AI_MIN_GAP_MS);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return await fn();
    } finally { this.active--; this.queue.shift()?.(); }
  }

  /** Ask for JSON matching `schema`. Temperature 0 so the same input gives the same answer as far as the model allows. */
  /** `quick`: one try with a short timeout, for things a page waits on (suggestions). */
  async json<T>(purpose: string, slot: ModelSlot, system: string, user: string, schema: Schema, quick = false): Promise<T> {
    if (this.offline) throw new Error('AI is offline (no GEMINI_API_KEY)');
    let model = this.model(slot);
    for (let attempt = 1; ; attempt++) {
      const t0 = Date.now();
      try {
        const out = await this.slot(async () => {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST', signal: AbortSignal.timeout(quick ? 12_000 : 60_000),
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: 'user', parts: [{ text: user }] }],
              generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema },
            }),
          });
          const body = await r.json().catch(() => ({})) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }; error?: { message?: string } };
          if (!r.ok) throw Object.assign(new Error(body.error?.message ?? `Gemini ${r.status}`), { status: r.status });
          const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
          return { data: JSON.parse(text) as T, usage: body.usageMetadata };
        });
        await this.record(purpose, model, Date.now() - t0, true, null, out.usage?.promptTokenCount, out.usage?.candidatesTokenCount);
        return out.data;
      } catch (e) {
        const err = e as Error & { status?: number };
        await this.record(purpose, model, Date.now() - t0, false, err.message.slice(0, 300));
        if (quick) throw err;
        const unavailable = err.status === 404 || (err.status ?? 0) >= 500 || err.name === 'TimeoutError' || /timeout|aborted/i.test(err.message);
        if (unavailable && attempt >= 2 && model !== env.GEMINI_MODEL_FALLBACK) { this.log.warn(`${model} unavailable, falling back to ${env.GEMINI_MODEL_FALLBACK}`); model = env.GEMINI_MODEL_FALLBACK; continue; }
        // Gemini sometimes answers "User location is not supported" intermittently (the next call works), so retry it too.
        const transient = /location is not supported/i.test(err.message);
        const retry = attempt < 5 && (!err.status || err.status === 429 || err.status >= 500 || transient);
        if (!retry) throw err;
        this.log.warn(`${purpose} attempt ${attempt} failed (${err.message.slice(0, 80)}), retrying`);
        await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      }
    }
  }

  private record(purpose: string, model: string, ms: number, ok: boolean, error: string | null, tokensIn?: number, tokensOut?: number) {
    return this.db.aiCall.create({ data: { purpose, model, ms, ok, error, tokensIn, tokensOut } }).catch(() => undefined);
  }
}
