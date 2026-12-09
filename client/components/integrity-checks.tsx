'use client';
import type { IntegrityCheck } from '@projx/shared';

const PILL = { clear: 'g', flag: 'r', pending: 'n', off: 'n' } as const;
const WORD = { clear: 'Clear', flag: 'Check', pending: 'Running', off: 'Off' } as const;

/** Every integrity check with its percentage, 0% included, so a clean result is visible rather than missing (9 Dec 2026). */
export function IntegrityChecks({ checks, testId = 'integrity-checks' }: { checks: IntegrityCheck[]; testId?: string }) {
  return (
    <div className="facts" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }} data-testid={testId}>
      {checks.map((c) => (
        <div key={c.key} data-testid={`check-${c.key}`} title={c.text}>
          <span>{c.label}</span>
          <b className={c.state === 'flag' ? 't-r' : ''}>{c.pct != null ? `${c.pct}%` : c.state === 'clear' ? '—' : WORD[c.state]}</b>
          <span className={`pill ${PILL[c.state]}`} style={{ alignSelf: 'flex-start' }}>{WORD[c.state]}</span>
          <span className="ms" style={{ fontSize: 12 }}>{c.text}</span>
        </div>
      ))}
    </div>
  );
}
