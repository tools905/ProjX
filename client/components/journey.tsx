/** The student's path through one assessment (prototype's 5-step progress). `at` = index of the current step. */
export function Journey({ team, at }: { team: boolean; at: number }) {
  const steps = [...(team ? ['Team'] : []), 'Submit', 'Checks', 'Viva', 'Graded'];
  const cur = team ? at : Math.max(0, at - 1);
  return (
    <ol className="journey" aria-label="Progress" data-testid="journey">
      {steps.map((s, i) => <li key={s} className={i < cur ? 'd' : i === cur ? 'c' : ''} aria-current={i === cur ? 'step' : undefined}>{s}</li>)}
    </ol>
  );
}
