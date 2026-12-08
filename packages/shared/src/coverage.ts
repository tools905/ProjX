/**
 * How much of a project the AI actually read (F-EVAL-13). Unreadable files and heavy shortening are
 * reported to faculty and send the project to "Check", instead of being silently marked as missing work.
 */

/** The text stored for a submitted file with no readable text (a scanned PDF, an image, an unknown format). */
export const UNREADABLE_FILE_TEXT = '[no readable text in this file]';
/** The text stored for a submitted repository that could not be read. */
export const UNREADABLE_REPO_TEXT = '[repository could not be read]';
/** Below this share of the project's text shown to the AI, the project goes to "Check". */
export const SHORTENED_REVIEW_BELOW = 0.6;

export interface EvalFlag { code: string; detail: string }

export function coverageFlags(o: {
  parts: { source: string; text: string }[];
  /** characters of project text the AI was shown, and the total available */
  shownChars: number; totalChars: number;
  /** files the prompt shortened, with their length and what was kept */
  shortened: { source: string; total: number; kept: number }[];
}): EvalFlag[] {
  const flags: EvalFlag[] = [];
  const unreadable = o.parts.filter((p) => !p.text.trim() || p.text === UNREADABLE_FILE_TEXT || p.text === UNREADABLE_REPO_TEXT).map((p) => p.source);
  if (unreadable.length) flags.push({ code: 'UNREADABLE_FILE', detail: `ProjX could not read ${unreadable.length === 1 ? 'this' : 'these'}: ${unreadable.join('; ')}. The AI marked only what it could read, so marks that depend on ${unreadable.length === 1 ? 'it' : 'them'} may be too low.` });
  if (o.totalChars > 0 && o.shownChars / o.totalChars < SHORTENED_REVIEW_BELOW) {
    const pct = Math.round((o.shownChars / o.totalChars) * 100);
    const most = [...o.shortened].sort((a, b) => (b.total - b.kept) - (a.total - a.kept)).slice(0, 3)
      .map((s) => `${s.source} (${Math.round((s.kept / Math.max(1, s.total)) * 100)}% kept)`);
    flags.push({ code: 'SHORTENED', detail: `The project is long, so the AI read about ${pct}% of its text (${o.shownChars.toLocaleString('en-IN')} of ${o.totalChars.toLocaleString('en-IN')} characters).${most.length ? ` Most shortened: ${most.join(', ')}.` : ''} Work in the parts it did not see could not earn marks.` });
  }
  return flags;
}
