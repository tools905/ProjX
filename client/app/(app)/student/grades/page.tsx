'use client';
import Link from 'next/link';
import { RoleGate } from '@/components/role-gate';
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
        {data?.items.map((g) => (
          <Link key={g.id} href={`/student/grades/${g.id}`} className="card hcard srow" data-testid="grade-card">
            <span className="eye">{g.course}</span>
            <h2>{g.title}</h2>
            {g.published && g.final != null
              ? <b className="mono" style={{ fontSize: 28 }} data-testid="grade">{g.final}<span className="ms"> / {g.max}</span></b>
              : <span className="pill n">{g.updating ? 'Being updated' : g.published ? 'No result' : 'Being reviewed'}</span>}
          </Link>
        ))}
      </div>
    </main>
  );
}
