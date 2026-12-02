import { createBrowserClient } from '@supabase/ssr';
import type { Session } from '@supabase/supabase-js';

let client: ReturnType<typeof createBrowserClient> | null = null;
let current: Session | null = null;
let ready: Promise<void> | null = null;

/** One browser client for the whole app. */
export const supabase = () => (client ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!));

/**
 * The current access token, kept in memory from auth events. Calling
 * getSession() for every request can deadlock on supabase-js's auth lock
 * when several requests start at once.
 */
export async function accessToken(): Promise<string | null> {
  ready ??= new Promise<void>((resolve) => {
    supabase().auth.onAuthStateChange((_event, session) => { current = session; resolve(); });
  });
  await ready;
  return current?.access_token ?? null;
}
