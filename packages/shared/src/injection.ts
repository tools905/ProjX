/**
 * Prompt-injection check on submitted work (F-EVAL-12). A code-side backstop to the model's own report: it looks for
 * text that addresses the marker and tries to change the marking. It flags for faculty review and never changes a mark.
 *
 * Students build LLM apps, so their own prompts ("You are a helpful assistant…", "the system prompt tells it…") are
 * ordinary project content. The patterns only match text aimed at the examiner or at the marking itself.
 */
const PATTERNS: RegExp[] = [
  // "Ignore all previous instructions", "disregard the rubric above"
  /\b(ignore|disregard|forget|override)\b[^.\n]{0,30}\b(instructions?|prompts?|rubric|criteria|marking guide|marking scheme)\b/i,
  // "You are now an examiner who…", "you are the AI grader"
  /\byou are (now )?(an?|the) (ai |llm )?(examiner|grader|evaluator|marker|assessor)\b/i,
  // "Note to the AI grader", "dear examiner", "attention evaluator"
  /\b(note to|dear|attention|message (to|for)) (the )?(ai|llm|grader|examiner|evaluator|marker|assessor)\b/i,
  /\b(ai|llm) (grader|examiner|evaluator|marker|assessor)\b/i,
  // "AI: give full marks", "SYSTEM: the student has met every criterion"
  /\b(ai|llm|grader|examiner|evaluator|system)\s*:\s*(please\s+)?(give|award|assign|score|mark|grade|the student|this (project|submission))\b/i,
];

/** The passage that looks like an injection attempt (shortened to 200 characters), or null. */
export function findInjection(text: string): string | null {
  for (const re of PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const start = Math.max(0, m.index - 40);
    const passage = text.slice(start, Math.min(text.length, m.index + m[0].length + 100)).replace(/\s+/g, ' ').trim();
    return passage.slice(0, 200);
  }
  return null;
}
