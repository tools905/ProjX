'use client';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Bars, HBars, Meter, Stack } from '@/components/charts';
import { RoleGate } from '@/components/role-gate';
import { CountUp } from '@/components/swipe';
import { ErrorCard, Loading } from '@/components/ui';
import { countdown } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface I {
  id: string; title: string; course: string; status: string; dueAt: string | null; resultsPublishedAt: string | null; max: number;
  performance: {
    students: number; submitted: number; late: number; marked: number; avg: number | null; median: number | null; best: number | null; lowest: number | null; pass: number | null;
    bands: { label: string; from: number; names: string[] }[];
    criteria: { name: string; max: number; avg: number | null; pct: number | null; modelA: number | null; modelB: number | null; disagree: number; adjusted: number }[];
    top: { name: string; final: number | null }[]; bottom: { name: string; final: number | null }[];
  };
  ai: { queued: number; running: number; done: number; failed: number; scores: number; agree: number | null; avgGap: number | null; check: number; adjusted: number; copying: number; avgSeconds: number | null;
    grievances: { raised: number; open: number; upheld: number; rejected: number } };
}
const band = (from: number) => (from >= 70 ? 'var(--g)' : from >= 40 ? 'var(--a)' : 'var(--r)');

/** One assessment at a glance: interactive charts of how students did and how the AI marked. */
export default function InsightsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RoleGate role="faculty"><Insights id={id} /></RoleGate>;
}

function Insights({ id }: { id: string }) {
  const { data: d, error, loading, reload } = useApi<I>(`/v1/faculty/assessments/${id}/insights`);
  const params = useSearchParams();
  const [tab, setTab] = useState<'perf' | 'ai'>(params.get('tab') === 'ai' ? 'ai' : 'perf'); // ?tab=ai from the dashboard
  const [sel, setSel] = useState<number | null>(null);
  const busy = !!d && d.ai.queued + d.ai.running > 0;
  useEffect(() => { if (!busy) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [busy, reload]);
  if (loading && !d) return <main className="wrap"><Loading /></main>;
  if (error || !d) return <main className="wrap"><ErrorCard error={error} retry={reload} /></main>;
  const p = d.performance, ai = d.ai;
  const past = d.dueAt ? new Date(d.dueAt).getTime() < Date.now() : false;
  const names = sel != null ? p.bands[sel]!.names : null;
  return (
    <main className="wrap">
      <Link className="back" href="/faculty/assessments">← Assessments</Link>
      <div className="head rise">
        <div><h1>{d.title}</h1><p className="sub">{d.course} · {d.dueAt ? (past ? 'closed ' : 'due ') + new Date(d.dueAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'no due date'}{!past && d.dueAt ? ` · ${countdown(d.dueAt)}` : ''}</p></div>
        <div className="acts">
          <Link className="btn" href={`/faculty/assessments/${id}/students`}>Students</Link>
          <Link className="btn" href={`/faculty/assessments/${id}`}>Edit</Link>
          <Link className="btn p" href={`/faculty/assessments/${id}/results`}>{d.resultsPublishedAt ? 'Results' : 'Review & publish'}</Link>
        </div>
      </div>

      <div className="grid g4 rise" style={{ animationDelay: '60ms' }}>
        <div className="card kpi"><b className="mono"><CountUp to={p.submitted} /></b><span className="ms">submitted of {p.students}{p.late ? ` · ${p.late} late` : ''}</span></div>
        <div className="card kpi"><b className="mono" style={{ color: 'var(--g)' }}><CountUp to={p.marked} /></b><span className="ms">marked by AI{busy ? ' · marking now' : ''}</span></div>
        <div className="card kpi"><b className="mono">{p.avg ?? '—'}<span className="ms" style={{ fontSize: 14 }}> / {d.max}</span></b><span className="ms">average{p.median != null ? ` · median ${p.median}` : ''}</span></div>
        <div className="card kpi"><b className="mono" style={{ color: d.resultsPublishedAt ? 'var(--g)' : 'var(--a)' }}>{d.resultsPublishedAt ? 'Yes' : 'No'}</b><span className="ms">results published</span></div>
      </div>

      <div className="tabs2" role="tablist">
        <button role="tab" aria-selected={tab === 'perf'} className={tab === 'perf' ? 'on' : ''} onClick={() => setTab('perf')}>Student performance</button>
        <button role="tab" aria-selected={tab === 'ai'} className={tab === 'ai' ? 'on' : ''} onClick={() => setTab('ai')}>AI evaluation</button>
      </div>

      {!p.marked && tab === 'perf' && (
        <div className="card"><b>No marks yet</b><p className="sub">{past ? 'AI marking starts automatically after the deadline. Charts appear as projects are marked.' : `AI marking starts at the deadline. ${p.submitted} submitted so far.`}</p></div>
      )}

      {tab === 'perf' && p.marked > 0 && (
        <>
          <section className="card rise" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="distribution">
            <div className="ch"><h2>How marks are spread</h2><span className="ms">Tap a bar to see who is in it</span></div>
            <Bars label="Students by mark band" data={p.bands.map((b) => ({ label: b.label, value: b.names.length, hint: `${b.names.length} project${b.names.length === 1 ? '' : 's'}`, color: band(b.from) }))} selected={sel} onSelect={setSel} />
            {names && (
              <div className="card rise" style={{ background: 'var(--s2)', padding: 14 }}>
                <b>{p.bands[sel!]!.label}</b> <span className="ms">· {names.length} project{names.length === 1 ? '' : 's'}</span>
                <p style={{ margin: '6px 0 0' }}>{names.length ? names.join(', ') : 'Nobody in this band.'}</p>
              </div>
            )}
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
              <Meter pct={p.pass} label="Pass rate" sub="at least 40% of the marks" />
              <span className="ms">Best <b className="mono" style={{ color: 'var(--ink)' }}>{p.best ?? '—'}</b> · Lowest <b className="mono" style={{ color: 'var(--ink)' }}>{p.lowest ?? '—'}</b> out of {d.max}</span>
            </div>
          </section>
          <div className="split">
            <section className="card rise" style={{ display: 'flex', flexDirection: 'column', gap: 12, animationDelay: '80ms' }}>
              <h2>Average by criterion</h2>
              <HBars label="Average percentage by criterion" rows={p.criteria.map((c) => ({ label: c.name, value: c.pct, hint: `Average ${c.avg ?? '—'} of ${c.max}${c.adjusted ? ` · ${c.adjusted} changed by you` : ''}` }))} />
              <p className="ms" style={{ margin: 0 }}>The lowest bar is where the batch struggled most.</p>
            </section>
            <section className="card rise" style={{ display: 'flex', flexDirection: 'column', gap: 10, animationDelay: '120ms' }}>
              <h2>Top and bottom</h2>
              {p.top.map((r, i) => <div key={`t${i}`} className="ch"><span><span className="mono ms">{i + 1}.</span> {r.name}</span><b className="mono t-g">{r.final}</b></div>)}
              {p.bottom.length > 0 && p.marked > 5 && <><hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />
                {p.bottom.map((r, i) => <div key={`b${i}`} className="ch"><span>{r.name}</span><b className="mono" style={{ color: 'var(--r)' }}>{r.final}</b></div>)}</>}
              <Link className="ms" href={`/faculty/assessments/${id}/results`}>Full ranking →</Link>
            </section>
          </div>
        </>
      )}

      {tab === 'ai' && (
        <>
          <section className="card rise" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ch"><h2>Marking progress</h2>{busy && <span className="ms"><span className="livedot" /> Updating live</span>}</div>
            <Stack label="AI marking" total={Math.max(1, ai.done + ai.running + ai.queued + ai.failed + Math.max(0, p.submitted - ai.done - ai.running - ai.queued - ai.failed))}
              parts={[{ value: ai.done, color: 'var(--g)', label: 'marked' }, { value: ai.running, color: 'var(--b)', label: 'marking now' }, { value: ai.queued, color: 'var(--a)', label: 'waiting' },
                { value: ai.failed, color: 'var(--r)', label: 'failed' }, { value: Math.max(0, p.submitted - ai.done - ai.running - ai.queued - ai.failed), color: 'var(--line2)', label: past ? 'not started' : 'starts at the deadline' }]} />
            {ai.avgSeconds != null && <span className="ms">About {ai.avgSeconds < 90 ? `${ai.avgSeconds} seconds` : `${Math.round(ai.avgSeconds / 60)} minutes`} per project, from queue to result.</span>}
          </section>
          {ai.done > 0 && (
            <>
              <div className="grid g3 rise" style={{ animationDelay: '60ms' }}>
                <div className="card"><Meter pct={ai.agree} label="Models agree" sub={`within 1 mark on ${ai.scores} criterion marks · average gap ${ai.avgGap ?? '—'}`} /></div>
                <div className="card"><Meter pct={ai.done ? Math.round(((ai.done - ai.check) / ai.done) * 100) : null} label="Clear without review" sub={`${ai.check} marked “Check” for you`} /></div>
                <div className="card"><Meter pct={ai.scores ? Math.round(((ai.scores - ai.adjusted) / ai.scores) * 100) : null} label="Kept as the AI marked" sub={`${ai.adjusted} mark${ai.adjusted === 1 ? '' : 's'} changed by you`} color="var(--b)" /></div>
              </div>
              <section className="card rise" style={{ display: 'flex', flexDirection: 'column', gap: 12, animationDelay: '100ms' }} data-testid="model-compare">
                <h2>Two models, criterion by criterion</h2>
                <HBars label="Average mark by each AI model" legend={['Model A', 'Model B']} unit="" max={Math.max(...p.criteria.map((c) => c.max), 1)}
                  rows={p.criteria.map((c) => ({ label: c.name, value: c.modelA, value2: c.modelB, hint: `Out of ${c.max} · ${c.disagree} project${c.disagree === 1 ? '' : 's'} where the models differed by more than 1 mark` }))} />
                <p className="ms" style={{ margin: 0 }}>Each criterion is marked by two different models. If they differ by more than 1 mark the project is marked “Check”; otherwise the mark is their average.</p>
              </section>
              <section className="card rise" style={{ display: 'flex', flexDirection: 'column', gap: 12, animationDelay: '140ms' }}>
                <h2>After results</h2>
                <Bars label="Grievances" height={140} data={[
                  { label: 'Raised', value: ai.grievances.raised, color: 'var(--b)' }, { label: 'Open', value: ai.grievances.open, color: 'var(--a)' },
                  { label: 'Upheld', value: ai.grievances.upheld, color: 'var(--g)', hint: 'became a clarification' }, { label: 'Rejected', value: ai.grievances.rejected, color: 'var(--line2)' },
                  { label: 'Copying flagged', value: ai.copying, color: 'var(--r)' }]} />
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
}
