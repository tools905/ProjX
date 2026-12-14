'use client';
import { authorshipLight, type IntegrityReport } from '@projx/shared';
import { useApi } from '@/lib/hooks';

interface VivaLite { submissionId: string; name: string; status: string; authorship: number | null; evidence: unknown[]; transcript: { role: string }[]; questions: { about?: string }[] }
type Tone = 'g' | 'a' | 'r' | 'n';
const COLOR: Record<Tone, string> = { g: 'var(--g)', a: 'var(--a)', r: 'var(--r)', n: 'var(--line, #3a3a3a)' };

function Ring({ pct, label, tone }: { pct: number; label: string; tone: Tone }) {
  const r = 34, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={label} style={{ flex: 'none' }}>
      <circle cx="42" cy="42" r={r} fill="none" stroke="var(--s2, #2a2a2a)" strokeWidth="7" />
      <circle cx="42" cy="42" r={r} fill="none" stroke={COLOR[tone]} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 42 42)" />
      <text x="42" y="47" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor">{label}</text>
    </svg>
  );
}

function Card({ testId, title, ring, pill, tone, text }: { testId: string; title: string; ring: { pct: number; label: string }; pill: string; tone: Tone; text: string }) {
  return (
    <div className="card" data-testid={testId} style={{ padding: 14, display: 'flex', gap: 14, alignItems: 'center', minWidth: 0 }}>
      <Ring pct={ring.pct} label={ring.label} tone={tone} />
      <div className="dcol" style={{ gap: 6, minWidth: 0 }}>
        <span className="ms" style={{ textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>{title}</span>
        <span className={`pill ${tone}`} style={{ alignSelf: 'flex-start' }}>{pill}</span>
        <span className="ms" style={{ fontSize: 12 }}>{text}</span>
      </div>
    </div>
  );
}

/**
 * The three evidence cards at the top of a project (copy-paste similarity, oral authorship from the AI viva, citations),
 * shown for every project, clean ones included, so faculty see the checks ran (9 Dec 2026 design).
 */
export function EvidenceCards({ assessmentId, submissionId, copyingPct, threshold, report, limits }: { assessmentId: string; submissionId: string | null; copyingPct: number | null; threshold: number; report: IntegrityReport | null; limits?: { authorshipAmberPct: number; authorshipRedPct: number } }) {
  const { data } = useApi<{ enabled: boolean; items: VivaLite[] }>(`/v1/assessments/${assessmentId}/vivas`);
  const copy = Math.round(copyingPct ?? 0);
  const copyTone: Tone = copy >= threshold ? 'r' : copy >= threshold / 2 ? 'a' : 'g';

  const vivas = (data?.items ?? []).filter((v) => v.submissionId === submissionId);
  const scored = vivas.filter((v) => v.authorship != null);
  const auth = scored.length ? Math.round(scored.reduce((n, v) => n + (v.authorship ?? 0), 0) / scored.length) : null;
  const light = authorshipLight(auth, limits?.authorshipAmberPct, limits?.authorshipRedPct);
  const authTone: Tone = light === 'green' ? 'g' : light === 'amber' ? 'a' : light === 'red' ? 'r' : 'n';
  const answers = vivas.reduce((n, v) => n + v.transcript.filter((t) => t.role === 'student').length, 0);
  const followUps = vivas.reduce((n, v) => n + v.questions.filter((q) => q.about === 'clarify').length, 0);
  const vivaText = !data ? 'Loading the AI viva…'
    : !data.enabled ? 'AI viva is off for this assessment.'
    : !vivas.length ? 'No viva yet. It opens once the AI evaluation is done.'
    : auth == null ? `${vivas.filter((v) => v.status === 'done').length} of ${vivas.length} taken · marking runs after each viva.`
    : `${scored.length} of ${vivas.length} student${vivas.length === 1 ? '' : 's'} · ${answers} answers · ${followUps} follow-up${followUps === 1 ? '' : 's'} on unclear parts. Below ${limits?.authorshipRedPct ?? 65}% goes to Check.`;

  const c = report?.citations;
  const cites = c && c.total ? { v: c.verified, t: c.total } : null;
  const citeTone: Tone = !cites ? 'n' : cites.v === cites.t ? 'g' : cites.v / cites.t >= 0.8 ? 'a' : 'r';

  return (
    <div data-testid="evidence-cards" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 12 }}>
      <Card testId="ev-copying" title="Copy-paste similarity" ring={{ pct: copy, label: `${copy}%` }} tone={copyTone}
        pill={`${copy}% — ${copy >= threshold ? 'Check' : 'Passed'}`}
        text={`Matching text with other projects in this assessment (≤ ${threshold}% passes). Starter files are excluded.`} />
      <Card testId="ev-authorship" title="Oral authorship confidence" ring={{ pct: auth ?? 0, label: auth != null ? `${auth}%` : '—' }} tone={authTone}
        pill={auth != null ? `${auth}% — ${light === 'green' ? 'Verified' : light === 'amber' ? 'Check' : 'Low'}` : data?.enabled === false ? 'Off' : 'Viva pending'}
        text={vivaText} />
      <Card testId="ev-citations" title="Automated citation verifier" ring={{ pct: cites ? (100 * cites.v) / cites.t : 0, label: cites ? `${cites.v}/${cites.t}` : '—' }} tone={citeTone}
        pill={cites ? `${cites.v} / ${cites.t} Verified` : report ? 'No references found' : 'Running'}
        text="References checked against Crossref and OpenAlex at submission." />
    </div>
  );
}
