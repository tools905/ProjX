'use client';
import { useEffect } from 'react';
import { useApi } from '@/lib/hooks';

export type Suggestions = Record<string, { value: unknown; source: string }>;
/** AI / past-assessment suggestions for this assessment. Empty when there are none. */
export function useSuggestions(id: string, deps: unknown[] = []) {
  const { data, reload } = useApi<{ items: Suggestions }>(`/v1/assessments/${id}/suggestions`);
  const key = JSON.stringify(deps);
  useEffect(() => { reload(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return data?.items ?? {};
}

/** One suggestion line under an input. Renders nothing when there is no suggestion or it already matches. */
export function Suggest({ s, current, show, onUse }: { s?: { value: unknown; source: string }; current: unknown; show?: (v: unknown) => string; onUse: (v: unknown) => void }) {
  if (!s || JSON.stringify(s.value) === JSON.stringify(current)) return null;
  const text = show ? show(s.value) : String(s.value);
  return (
    <div className="ms" data-testid="suggestion" style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginTop: 4 }}>
      <span style={{ flex: 1 }}>Suggested: <span style={{ color: 'var(--ink2)' }}>{text.length > 220 ? `${text.slice(0, 220)}…` : text}</span></span>
      <button type="button" className="lnk" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => onUse(s.value)}>{current !== '' && current != null ? 'Replace mine' : 'Use'}</button>
    </div>
  );
}
