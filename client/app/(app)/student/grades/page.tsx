'use client';
import Link from 'next/link';
import { RoleGate } from '@/components/role-gate';
import { ScoreRing } from '@/components/swipe';
import { ErrorCard, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';

interface Item { id: string; title: string; course: string; published: boolean; final: number | null; max: number | null; updating: boolean }

/** Grades: one card per project. Scores appear only after faculty publish results. */
export default function GradesPage() { return <RoleGate role="student"><Grades /></RoleGate>; }

function Grades() {
  const { data, error, loading, reload } = useApi<{ items: Item[] }>('/v1/student/grades');
  return (
    <main className="wrap">
      <div className="head"><div><h1>Grades</h1><p className="sub">Your results, with the reason for every mark.</p></div></div>
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !data.items.length && <div className="card"><b>No projects yet</b><p className="sub">Results appear here once your faculty publish them.</p></div>}
      <div className="grid g2">
        {data?.items.map((g, i) => (
          <Link key={g.id} href={`/student/grades/${g.id}`} className="card lift rise" data-testid="grade-card" style={{ display: 'flex', alignItems: 'center', gap: 18, animationDelay: `${Math.min(i, 8) * 60}ms` }}>
            {g.published && g.final != null && <ScoreRing value={g.final} max={g.max!} size={84} />}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
              <span className="eye">{g.course}</span>
              <h2>{g.title}</h2>
              {g.published && g.final != null
                ? <span className="go"><span data-testid="grade" className="mono">{g.final} / {g.max}</span> <span>See why →</span></span>
                : <span className="pill n" style={{ alignSelf: 'flex-start' }}>{g.updating ? 'Being updated' : g.published ? 'Waiting for your result' : 'Being reviewed'}</span>}
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
