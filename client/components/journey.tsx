/**
 * The student's path through one project: Team → Submit → AI evaluation → AI viva → Results. `at` is the API's step
 * (0 team, 1 submit, 2 evaluation, 3 viva, 4 results). The AI viva step shows whenever the assessment has a viva (F-VIVA-05).
 */
export function Journey({ team, at, viva }: { team: boolean; at: number; viva: boolean }) {
  const steps: [string, number][] = [...(team ? [['Team', 0] as [string, number]] : []), ['Submit', 1], ['AI evaluation', 2], ...(viva ? [['AI viva', 3] as [string, number]] : []), ['Results', 4]];
  return (
    <ol className="journey" aria-label="Progress" data-testid="journey">
      {steps.map(([s, n]) => { const st = n < at ? 'd' : n === at ? 'c' : ''; return <li key={s} className={st} aria-current={st === 'c' ? 'step' : undefined}>{s}</li>; })}
    </ol>
  );
}
