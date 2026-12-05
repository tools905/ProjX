/**
 * Quotes and AI reasons shown to people, without the markdown or LaTeX they were written in (5 Dec 2026).
 * A README quoted as "**Stream State Machine**: `SCHEDULED` → `LIVE`" reads as "Stream State Machine: SCHEDULED → LIVE".
 * Display only: evidence is matched against the project text before this runs.
 */
export function readable(s: string): string {
  return s
    .replace(/\$([^$]{1,200})\$/g, (_, m: string) => m.replace(/\\text\{([^}]*)\}/g, '$1').replace(/\\(left|right|cdot|,|;)/g, (x) => (x === '\\cdot' ? '·' : '')).replace(/\\([a-zA-Z]+)/g, '$1').replace(/[{}]/g, '').replace(/_/g, ''))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images → alt text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links → their text
    .replace(/(\*\*|__)(.+?)\1/g, '$2') // bold
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1$2') // italics
    .replace(/`{1,3}([^`]*)`{1,3}/g, '$1') // code
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]\s|\d+\.\s)\s*/gm, '') // headings, quotes, list markers
    .replace(/<\/?[a-z][^>]*>/gi, '') // stray HTML tags
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

/** "68.38" → "68%": percentages people read are whole numbers. */
export const pct = (n: number | null | undefined) => `${Math.round(n ?? 0)}%`;
