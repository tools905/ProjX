/** The student's path through one project (pilot): Team → Submit → Evaluation → Results. `at` = index of the current step (0 = team). */
export function Journey({ team, at }: { team: boolean; at: number }) {
  const steps = [...(team ? ['Team'] : []), 'Submit', 'AI evaluation', 'Results'];
  const cur = team ? at : Math.max(0, at - 1);
  return (
    <ol className="journey" aria-label="Progress" data-testid="journey">
      {steps.map((s, i) => <li key={s} className={i < cur ? 'd' : i === cur ? 'c' : ''} aria-current={i === cur ? 'step' : undefined}>{s}</li>)}
    </ol>
  );
}
