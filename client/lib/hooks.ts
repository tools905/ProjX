'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiFailure } from './api';

/** Load JSON from the API; `reload()` refetches. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    try { const d = await api<T>(path); if (n === seq.current) { setData(d); setError(null); } }
    catch (e) { if (n === seq.current) setError(e instanceof ApiFailure ? e : new ApiFailure(0, { code: 'INTERNAL', message: 'ProjX is not reachable.' })); }
    finally { if (n === seq.current) setLoading(false); }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

/** Poll a background job until it finishes. Resolves with its output, rejects if it failed. */
export async function waitForJob<T = unknown>(job: { queue: string; jobId: string }, onTick?: () => void): Promise<T> {
  for (let i = 0; i < 180; i++) {
    const j = await api<{ state: string; output: T }>(`/v1/jobs/${job.queue}/${job.jobId}`);
    if (j.state === 'completed') return j.output;
    if (j.state === 'failed') throw new Error('The job failed. Try again.');
    onTick?.();
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('This is taking longer than expected. Check back in a minute.');
}

export const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
