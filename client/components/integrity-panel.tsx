'use client';
import { integritySummary, type IntegrityReport } from '@projx/shared';
import { IntegrityChecks } from './integrity-checks';

/** Integrity checks in the project drawer: citations checked against Crossref/OpenAlex, web matches, and code similarity. */
export function IntegrityPanel({ report, copyingPct = null, threshold = 30 }: { report: IntegrityReport | null; copyingPct?: number | null; threshold?: number }) {
  if (!report) return <section className="dcol" style={{ gap: 6 }} data-testid="integrity-panel"><h3 style={{ margin: 0 }}>Integrity checks</h3><IntegrityChecks checks={integritySummary(null, copyingPct, threshold)} /></section>;
  const c = report.citations, w = report.web, k = report.code;
  const notFound = c?.items.filter((i) => i.status === 'not_found') ?? [];
  return (
    <section className="dcol" style={{ gap: 8 }} data-testid="integrity-panel">
      <h3 style={{ margin: 0 }}>Integrity checks</h3>
      <IntegrityChecks checks={integritySummary(report, copyingPct, threshold)} />
      {notFound.length > 0 && <details><summary className="ms">References we couldn’t find ({notFound.length})</summary>
        <ul className="rules" style={{ marginTop: 6 }}>{notFound.map((i, n) => <li key={n}>{i.ref}{i.doi ? <span className="ms"> · DOI {i.doi} doesn’t resolve</span> : null}</li>)}</ul>
        <p className="ms" style={{ margin: 0 }}>Not found on Crossref or OpenAlex. It may be a website, a book, or invented: check before deciding.</p></details>}
      {w?.matches.map((m, i) => <blockquote key={i} className="quote" style={{ margin: 0 }}>“{m.sentence}”<div className="ms">{Math.round(m.overlap * 100)}% matches <a className="lnk" href={m.url} target="_blank" rel="noreferrer">{m.title || m.url}</a></div></blockquote>)}
      {k && k.matches.length > 1 && <p className="ms" style={{ margin: 0 }}>Also similar: {k.matches.slice(1).map((m) => `${m.with} (${m.pct}%)`).join(', ')}</p>}
      <p className="ms" style={{ margin: 0 }}>These checks never change a mark on their own. You decide.</p>
    </section>
  );
}
