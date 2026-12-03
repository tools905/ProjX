'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BatchUpload } from '@/components/batch-upload';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, useToast } from '@/components/ui';
import { useApi } from '@/lib/hooks';

interface C { id: string; code: string; name: string; programme: string; term: string; isOwner: boolean; sections: { name: string; students: number }[]; students: number; cos: { total: number; approved: number; pending: number }; assessments: { draft: number; published: number }; toGrade: number }

/** Faculty landing: My courses (F-PROG-07). */
export default function FacultyHome() { return <RoleGate role="faculty"><Courses /></RoleGate>; }

function Courses() {
  const { data, error, loading, reload } = useApi<{ items: C[] }>('/v1/faculty/courses');
  const [batch, setBatch] = useState(false);
  const toast = useToast();
  return (
    <main className="wrap">
      <div className="head"><div><h1>My courses</h1><p className="sub">Your live courses and batches.</p></div>
        <div className="acts"><button className="btn" disabled={!data?.items.length} onClick={() => setBatch(true)}>+ Add a batch</button><Link className="btn p" href="/faculty/assessments">Assessments</Link></div></div>
      {batch && data && <BatchUpload courses={data.items} onClose={() => setBatch(false)} onDone={(n) => { setBatch(false); toast(`${n} students added and emailed`); reload(); }} />}
      {loading && !data && <Loading />}
      {error && <ErrorCard error={error} retry={reload} />}
      {data && !data.items.length && <div className="card" data-testid="no-courses"><b>No courses yet</b><p className="sub">Your programme office has not assigned you a course this term.</p></div>}
      <div className="grid g2">
        {data?.items.map((c) => (
          <article className="card hcard" key={c.id} data-testid="course-card">
            <div className="ch"><div><span className="eye">{c.programme} · {c.term}</span><h2>{c.code} {c.name}</h2></div>{c.toGrade > 0 && <span className="pill a">{c.toGrade} to grade</span>}</div>
            <div className="grid g3">
              <div className="stat"><b>{c.students}</b><span>Students</span></div>
              <div className="stat" title={c.sections.map((s) => `${s.name} (${s.students})`).join('\n')}><b>{c.sections.length}</b><span>{c.sections.length === 1 ? c.sections[0]!.name : `Batches · ${c.sections.slice(-2).map((s) => s.name).join(', ')}${c.sections.length > 2 ? ` +${c.sections.length - 2} more` : ''}`}</span></div>
              <div className="stat"><b>{c.assessments.published}</b><span>Assessments</span></div>
            </div>
            <div className="cardfoot">
              {c.cos.pending ? <span className="pill a">Outcomes waiting for approval</span> : c.cos.total ? <span className="pill g">{c.cos.approved} outcomes approved</span> : <span className="pill n">Course outcomes (optional)</span>}
              <Link className="btn" href={`/faculty/courses/${c.id}`}>{c.cos.total ? 'Course outcomes' : 'Add outcomes'}</Link>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
