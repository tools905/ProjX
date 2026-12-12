import { config } from 'dotenv';
import { join } from 'node:path';
import { z } from 'zod';
// server/.env.local first, then repo-root .env as a fallback.
config({ path: join(__dirname, '../.env.local') });
config({ path: join(__dirname, '../../.env') });

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_JWT_SECRET: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1),
  WORKER_IN_PROCESS: z.string().default('true').transform((v) => v === 'true'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  API_PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  /** Keep-alive (Render free plan sleeps after 15 min idle). Render sets RENDER_EXTERNAL_URL itself. */
  RENDER_EXTERNAL_URL: z.string().optional(),
  KEEPALIVE_URL: z.string().optional(),
  KEEPALIVE_MINUTES: z.coerce.number().default(10),
  /** Demo accounts sign in with one fixed code (shown on the login page). Only DEMO_DOMAINS; off with false. */
  DEMO_LOGIN_ENABLED: z.string().default('true').transform((v) => v === 'true'),
  DEMO_OTP: z.string().regex(/^\d{6}$/, 'DEMO_OTP must be 6 digits').default('123456'),
  DEMO_DOMAINS: z.string().default('demo.projx.in'),
  DEV_OUTBOX_ENABLED: z.string().default('false').transform((v) => v === 'true'),
  /** Optional. Raises GitHub's API limit for repo link checks (60/h without it). Read-only, public repos. */
  GITHUB_TOKEN: z.string().optional(),
  /** Tests only: let the link checker call local or private addresses (never on a server). */
  LINK_CHECK_ALLOW_PRIVATE: z.string().default('false').transform((v) => v === 'true'),
  /** E2B sandbox for running submitted GitHub repos (link runner). Unset = repos are reported as "could not run". */
  E2B_API_KEY: z.string().optional(),
  /** Gemini. Free key = seeded demo data only (CLAUDE.md #6). Without it the AI runs in offline mode (deterministic stand-in). */
  GEMINI_API_KEY: z.string().optional(),
  /** 'off' runs the viva in typed/browser mode even with a Gemini key (demos and local recording). */
  VIVA_LIVE: z.enum(['on', 'off']).default('on'),
  /** Which AI to call: 'groq' or 'gemini'. Unset: Groq when GROQ_API_KEY is set, else Gemini. */
  AI_PROVIDER: z.enum(['groq', 'gemini']).optional(),
  /** Groq (OpenAI-compatible API). Two different model families, so the cross-check is real. */
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL_A: z.string().default('qwen/qwen3.8-27b'), // llama-3.3-70b-versatile was retired by Groq (9 Dec 2026)
  GROQ_MODEL_B: z.string().default('openai/gpt-oss-120b'),
  GROQ_MODEL_FALLBACK: z.string().default('openai/gpt-oss-20b'), // llama-3.1-8b-instant is no longer offered
  /** Real email (pilot: Google Workspace SMTP, smtp.gmail.com:465 + an app password). Unset = dev mailbox only. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default('ProjX <no-reply@projx.local>'),
  /** Never deliver to these domains (seeded demo and test accounts). Comma-separated. They stay in the dev mailbox only. */
  EMAIL_SKIP_DOMAINS: z.string().default('demo.projx.in'),
  /** Shown at the bottom of every email, e.g. "Deloitte AI Workshops". */
  EMAIL_FOOTER: z.string().default('Demo University'),
  /** Two different model generations, so the cross-check is real. The free tier has no Pro quota and Flash is often overloaded; these answer in ~1-2 s. */
  GEMINI_MODEL_A: z.string().default('gemini-3.5-flash-lite'),
  /** AI viva: Gemini Live model and the WebSocket the browser connects to with a short-lived token (needs GEMINI_API_KEY). Without a key the viva runs in browser voice mode. */
  GEMINI_LIVE_MODEL: z.string().default('gemini-3.8-live'),
  GEMINI_LIVE_WS: z.string().default('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained'), // ephemeral tokens are v1alpha
  /** Web check: Tavily search API (free plan: 1,000 searches a month, no card). Unset = the web check is skipped. */
  TAVILY_API_KEY: z.string().optional(),
  /** Searches per project for the web check (each is one Tavily credit). */
  WEB_CHECK_SENTENCES: z.coerce.number().int().min(1).max(10).default(5),
  /** Polite contact for Crossref/OpenAlex ("mailto" pool, faster and kinder to their API). */
  CROSSREF_MAILTO: z.string().default('projx@example.com'),
  GEMINI_MODEL_B: z.string().default('gemini-3.1-flash-lite'),
  /** Used when a model stays overloaded (503) or is unavailable (404) after retries. */
  GEMINI_MODEL_FALLBACK: z.string().default('gemini-flash-lite-latest'),
  /** Free-tier friendly, per model (limits are per model): at most N calls at once, at least this many ms between call starts. */
  AI_CONCURRENCY: z.coerce.number().default(2),
  /** At most this many projects are evaluated at the same time (per API instance); the rest wait in the queue. */
  EVAL_MAX_PARALLEL: z.coerce.number().int().min(1).max(20).default(3),
  AI_MIN_GAP_MS: z.coerce.number().default(4500),
  /** Gemini thinking level for marking ('minimal' is fastest; empty = model default). */
  AI_THINKING: z.string().default('minimal'),
});
export const env = schema.parse(process.env);
