'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BatchUpload } from '@/components/batch-upload';
import { CreateModal } from '@/components/create-assessment';
import { useMe } from '@/components/me-provider';
import { RoleGate } from '@/components/role-gate';
import { ErrorCard, Loading, useToast } from '@/components/ui';
import { countdown } from '@/lib/format';
import { useApi } from '@/lib/hooks';

export interface Batch {
  id: string; courseId: string; title: string; status: string; mode: string; course: string; dueAt: string | null; resultsPublishedAt: string | null; students: number; submitted: number; late: number;
  marking: number; marked: number; failed: number; check: number; copying: number; grievancesOpen: number; grievances: number; unreleased: number; max: number | null; avg: number | null; median: number | null; pass: number | null;
}
interface O { actions: { kind: string; text: string; href: string; tone: 'g' | 'a' | 'r' | 'b' }[]; batches: Batch[] }
interface C { id: string; code: string; name: string; programme: string; term: string; sections: { name: string; students: number }[]; students: number; cos: { total: number; approved: number; pending: number } }

/** Where one assessment is, in a teacher's words, and the one thing to do next. */
function stage(b: Batch): { pill: [string, string]; line: string; cta: [string, string, boolean] } {
  const base = `/faculty/assessments/${b.id}`;
  const subs = `${b.submitted}${b.mode === 'team' ? ' teams' : `/${b.students}`} submitted`;
  if (b.status === 'draft') return { pill: ['n', 'Draft'], line: 'Not visible to students yet', cta: ['Continue editing', base, false] };
  const due = b.dueAt ? new Date(b.dueAt).getTime() : null;
  if (b.marking > 0) return { pill: ['b', 'AI marking'], line: `${b.marked} of ${b.marked + b.marking} marked`, cta: ['Watch', `${base}/insights`, false] };
  if (b.resultsPublishedAt && !b.unreleased && b.marked) {
    const still = due && due > Date.now() ? ` · ${subs}, closes ${countdown(b.dueAt)}` : '';
    if (b.grievancesOpen) return { pill: ['r', `${b.grievancesOpen} grievance${b.grievancesOpen > 1 ? 's' : ''}`], line: `Published · average ${b.avg ?? '—'}/${b.max ?? '—'}${still}`, cta: ['Answer', `${base}/results`, true] };
    return { pill: ['g', 'Published'], line: `Average ${b.avg ?? '—'}/${b.max ?? '—'}${b.pass != null ? ` · ${b.pass}% passed` : ''}${still}`, cta: b.check ? ['Review “Check”', `${base}/results`, true] : ['See results', `${base}/insights`, false] };
  }
  if (due && due > Date.now()) {
    const ai = b.marked ? ` · ${b.marked} marked by AI${b.check ? `, ${b.check} to check` : ''}` : '';
    return { pill: ['b', 'Open'], line: `${subs} · closes ${countdown(b.dueAt)}${ai}`, cta: b.check ? ['Review “Check”', `${base}/results`, true] : ['Track & nudge', `${base}/students`, false] };
  }
  if (!b.resultsPublishedAt || b.unreleased > 0) {
    if (!b.marked) return { pill: ['n', 'Closed'], line: `${subs} · nothing marked yet`, cta: ['Open', `${base}/insights`, false] };
    return { pill: ['a', 'Ready to publish'], line: `${b.marked} marked${b.check ? ` · ${b.check} to check` : ''}${b.avg != null ? ` · average ${b.avg}/${b.max}` : ''}`, cta: [b.check ? 'Review & publish' : 'Publish results', `${base}/results`, true] };
  }
  if (b.grievancesOpen) return { pill: ['r', `${b.grievancesOpen} grievance${b.grievancesOpen > 1 ? 's' : ''}`], line: `Published · average ${b.avg ?? '—'}/${b.max ?? '—'}`, cta: ['Answer', `${base}/results`, true] };
  return { pill: ['g', 'Published'], line: `Average ${b.avg ?? '—'}/${b.max ?? '—'}${b.pass != null ? ` · ${b.pass}% passed` : ''}`, cta: ['See results', `${base}/insights`, false] };
}

/** Faculty home: my courses, each with its assessments and the next step for each. */
export default function FacultyOverview() { return <RoleGate role="faculty"><Overview /></RoleGate>; }

function Overview() {
  const { me } = useMe();
  const router = useRouter();
  const toast = useToast();
  const courses = useApi<{ items: C[] }>('/v1/faculty/courses');
  const ov = useApi<O>('/v1/faculty/overview');
  const [create, setCreate] = useState<string | null>(null);
  const [batch, setBatch] = useState(false);
  const todo = ov.data?.actions.length ?? 0;
  const h = new Date().getHours();
  return (
    <main className="wrap">
      <div className="head rise"><div>
        <h1>{h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, {me.user.name}</h1>
        <p className="sub">{ov.data ? (todo ? `${todo} thing${todo > 1 ? 's' : ''} need${todo > 1 ? '' : 's'} you — marked below.` : 'You’re all caught up.') : 'Your courses and assessments.'}</p></div>
        <div className="acts"><button className="btn" disabled={!courses.data?.items.length} onClick={() => setBatch(true)}>+ Add students</button>
          <button className="btn p" disabled={!courses.data?.items.length} onClick={() => setCreate(courses.data!.items[0]!.id)}>+ New assessment</button></div></div>

      {(courses.loading && !courses.data) && <Loading />}
      {courses.error && <ErrorCard error={courses.error} retry={courses.reload} />}
      {courses.data && !courses.data.items.length && <div className="card" data-testid="no-courses"><b>No courses yet</b><p className="sub">Your programme office has not assigned you a course this term.</p></div>}

      {courses.data?.items.map((c, ci) => {
        const items = (ov.data?.batches ?? []).filter((b) => b.courseId === c.id)
          .sort((a, b) => (a.status === 'draft' ? 1 : 0) - (b.status === 'draft' ? 1 : 0) || (b.dueAt ?? '').localeCompare(a.dueAt ?? ''));
        return (
          <section key={c.id} className="card rise course" data-testid="course-card" style={{ animationDelay: `${ci * 60}ms` }}>
            <div className="ch">
              <div><span className="eye">{c.programme} · {c.term}</span><h2>{c.code} {c.name}</h2>
                <span className="ms">{c.students} students · {c.sections.map((s) => s.name).join(', ') || 'no batch yet'}</span></div>
              <div className="acts">
                <Link className="btn" href={`/faculty/courses/${c.id}`}>{c.cos.pending ? 'Outcomes (awaiting approval)' : 'Course outcomes'}</Link>
                <button className="btn" onClick={() => setCreate(c.id)}>+ Assessment</button>
              </div>
            </div>
            {!ov.data && !ov.error ? <Loading /> : !items.length ? (
              <p className="sub" style={{ margin: 0 }}>No assessments yet. <button className="lnk" onClick={() => setCreate(c.id)}>Create the first one</button> — upload your brief and the AI fills it in.</p>
            ) : (
              <div className="alist">
                {items.map((b) => {
                  const s = stage(b);
                  return (
                    <div key={b.id} className="arow" data-testid="course-assessment">
                      <Link href={b.status === 'draft' ? `/faculty/assessments/${b.id}` : `/faculty/assessments/${b.id}/insights`} className="amain">
                        <b>{b.title}</b><span className="ms">{s.line}</span>
                      </Link>
                      {b.status !== 'draft' && b.students > 0 && <span className="sbar amini" title={`${b.submitted} of ${b.students} submitted`}><i style={{ width: `${Math.min(100, (b.submitted / b.students) * 100)}%`, background: 'var(--g)' }} /></span>}
                      <span className={`pill ${s.pill[0]}`}>{s.pill[1]}</span>
                      <Link className={`btn ${s.cta[2] ? 'p' : ''}`} href={s.cta[1]}>{s.cta[0]}</Link>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {create && courses.data && <CreateModal courses={courses.data.items} initial={create} onClose={() => setCreate(null)} onCreated={(id) => router.push(`/faculty/assessments/${id}`)} />}
      {batch && courses.data && <BatchUpload courses={courses.data.items} onClose={() => setBatch(false)} onDone={(n) => { setBatch(false); toast(`${n} students added and emailed`); courses.reload(); }} />}
    </main>
  );
}
