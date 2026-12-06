'use client';
import type { IntegrityReport } from '@projx/shared';

/** Integrity checks in the project drawer: citations checked against Crossref/OpenAlex, web matches, and code similarity. */
export function IntegrityPanel({ report }: { report: IntegrityReport | null }) {
  if (!report) return <section className="dcol" style={{ gap: 6 }} data-testid="integrity-panel"><h3 style={{ margin: 0 }}>Integrity checks</h3><p className="ms" style={{ margin: 0 }}>Running after marking. Check back in a minute.</p></section>;
  const c = report.citations, w = report.web, k = report.code;
  const notFound = c?.items.filter((i) => i.status === 'not_found') ?? [];
  return (
    <section className="dcol" style={{ gap: 8 }} data-testid="integrity-panel">
      <h3 style={{ margin: 0 }}>Integrity checks</h3>
      <div className="facts" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))' }}>
        <div><span>References found</span><b className={notFound.length ? 't-r' : ''}>{c ? (c.total ? `${c.verified} of ${c.total} verified` : 'No reference list') : 'Not checked'}</b></div>
        <div><span>Web matches</span><b className={w?.matches.length ? 't-r' : ''}>{w ? (w.note ? 'Off' : `${w.matches.length} of ${w.checked} sentences`) : 'Not checked'}</b></div>
        <div><span>Code like another project</span><b className={k?.matches.length ? 't-r' : ''}>{k ? (k.matches.length ? `${k.matches[0]!.pct}% · ${k.matches[0]!.with}` : 'None') : 'Not checked'}</b></div>
      </div>
      {notFound.length > 0 && <details><summary className="ms">References we couldn’t find ({notFound.length})</summary>
        <ul className="rules" style={{ marginTop: 6 }}>{notFound.map((i, n) => <li key={n}>{i.ref}{i.doi ? <span className="ms"> · DOI {i.doi} doesn’t resolve</span> : null}</li>)}</ul>
        <p className="ms" style={{ margin: 0 }}>Not found on Crossref or OpenAlex. It may be a website, a book, or invented: check before deciding.</p></details>}
      {w?.matches.map((m, i) => <blockquote key={i} className="quote" style={{ margin: 0 }}>“{m.sentence}”<div className="ms">{Math.round(m.overlap * 100)}% matches <a className="lnk" href={m.url} target="_blank" rel="noreferrer">{m.title || m.url}</a></div></blockquote>)}
      {w?.note && <p className="ms" style={{ margin: 0 }}>{w.note}</p>}
      {k && k.matches.length > 1 && <p className="ms" style={{ margin: 0 }}>Also similar: {k.matches.slice(1).map((m) => `${m.with} (${m.pct}%)`).join(', ')}</p>}
      <p className="ms" style={{ margin: 0 }}>These checks never change a mark on their own. You decide.</p>
    </section>
  );
}
