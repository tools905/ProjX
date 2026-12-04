/**
 * Reads the ProjX assessment template (docs/templates, client/public/templates/assessment-template.docx) from its plain text.
 * Lines are "Label: value"; lists start with "-" and use "|" between columns. Unknown text is ignored.
 */
export interface Prefill {
  title?: string; mode?: 'individual' | 'team'; teamMin?: number; teamMax?: number;
  opensAt?: string; dueAt?: string; teamLockAt?: string; weightPct?: number;
  latePolicy?: { allowed: boolean; graceDays: number; penaltyPctPerDay: number };
  brief?: string;
  deliverables?: { kind: 'file' | 'repo' | 'url' | 'text'; label: string; required: boolean; types?: string[] }[];
  criteria?: { name: string; marks: number; description: string; guide: Record<string, string> }[];
  understanding?: Record<string, string>;
  similarityThreshold?: number; similarityPenaltyPct?: number;
}

const KEYS: Record<string, string> = {
  title: 'title', type: 'mode', 'who submits': 'mode', 'team size': 'teamSize', opens: 'opensAt', due: 'dueAt', 'due date': 'dueAt', deadline: 'dueAt',
  'team lock': 'teamLockAt', 'teams lock': 'teamLockAt', 'weight in final grade': 'weightPct', weight: 'weightPct', weightage: 'weightPct', 'late policy': 'late',
  brief: '#brief', 'what students submit': '#deliverables', 'what to submit': '#deliverables', rubric: '#rubric', "how you'll judge it": '#judge', 'how you will judge it': '#judge',
  'similarity threshold': 'simT', 'similarity penalty': 'simP', criterion: '@criterion',
  overall: 'u.summary', 'project summary': 'u.summary', goals: 'u.goals', notes: 'u.notes',
  excellent: 'g.excellent', average: 'g.average', weak: 'g.weak', 'must have': 'x.mustHave', 'must-haves': 'x.mustHave', 'common mistakes': 'g.mistakes', ignore: 'x.ignore',
  'viva questions': '#skip',
};
const num = (s: string) => { const m = s.match(/\d+(\.\d+)?/); return m ? Number(m[0]) : undefined; };
/** "2027-01-10 09:00" in IST unless a zone is given. */
export function istDate(s: string): string | undefined {
  const m = s.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?/);
  if (!m) { const d = new Date(s); return isNaN(d.getTime()) ? undefined : d.toISOString(); }
  const d = new Date(`${m[1]}T${(m[2] ?? '17:00').padStart(5, '0')}:00+05:30`);
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}
const KIND: Record<string, 'file' | 'repo' | 'url' | 'text'> = { file: 'file', files: 'file', upload: 'file', repo: 'repo', repository: 'repo', github: 'repo', link: 'url', url: 'url', text: 'text', written: 'text', answer: 'text' };

export function parseTemplate(text: string): Prefill | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.some((l) => /^title\s*:/i.test(l)) || !lines.some((l) => /^rubric\s*:?/i.test(l))) return null;
  const p: Prefill = {};
  let section = '';
  let crit: Prefill['criteria'] extends (infer T)[] | undefined ? T | null : never = null;
  const brief: string[] = [];
  for (const line of lines) {
    const kv = line.match(/^([A-Za-z' -]+?)\s*(?:\([^)]*\))?\s*:\s*(.*)$/);
    const key = kv ? KEYS[kv[1]!.trim().toLowerCase()] : undefined;
    if (key) {
      const v = kv![2]!.trim();
      if (key.startsWith('#')) { section = key; if (v && key === '#brief') brief.push(v); continue; }
      if (key === '@criterion') { section = '#judge'; crit = p.criteria?.find((c) => c.name.toLowerCase() === v.toLowerCase()) ?? null; continue; }
      if (!v) continue;
      if (key === 'title') p.title = v;
      else if (key === 'mode') p.mode = /team|group/i.test(v) ? 'team' : 'individual';
      else if (key === 'teamSize') { const [a, b] = v.match(/\d+/g)?.map(Number) ?? []; if (a) { p.teamMin = a; p.teamMax = b ?? a; } }
      else if (key === 'opensAt' || key === 'dueAt' || key === 'teamLockAt') p[key] = istDate(v);
      else if (key === 'weightPct') p.weightPct = num(v);
      else if (key === 'late') p.latePolicy = /none|no late|not allowed/i.test(v) ? { allowed: false, graceDays: 0, penaltyPctPerDay: 0 } : { allowed: true, graceDays: num(v) ?? 3, penaltyPctPerDay: Number(v.match(/(\d+)\s*%/)?.[1] ?? 10) };
      else if (key === 'simT') p.similarityThreshold = num(v);
      else if (key === 'simP') p.similarityPenaltyPct = num(v);
      else if (key.startsWith('u.')) (p.understanding ??= {})[key.slice(2)] = v;
      else if (key.startsWith('g.') && crit) crit.guide[key.slice(2)] = v;
      else if (key.startsWith('x.')) { if (crit) crit.guide[key.slice(2)] = v; else (p.understanding ??= {})[key.slice(2)] = v; }
      continue;
    }
    if (section === '#brief') brief.push(line);
    else if (line.startsWith('-')) {
      const cols = line.replace(/^-\s*/, '').split('|').map((c) => c.trim());
      if (section === '#deliverables' && cols.length >= 2) {
        p.deliverables ??= [];
        p.deliverables.push({ kind: KIND[cols[0]!.toLowerCase()] ?? 'file', label: cols[1]!, required: !/optional/i.test(cols[2] ?? 'required'), types: cols[3]?.split(/[ ,]+/).filter(Boolean) });
      } else if (section === '#rubric' && cols.length >= 2) {
        (p.criteria ??= []).push({ name: cols[0]!, marks: num(cols[1]!) ?? 1, description: cols[2] ?? '', guide: {} });
      }
    }
  }
  if (brief.length) p.brief = brief.join('\n');
  return p;
}
