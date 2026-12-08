'use client';
import { OUTCOMES_ENABLED } from '@projx/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Donut, Meter } from '@/components/charts';
import { Icon } from '@/components/icons';
import { BatchUpload } from '@/components/batch-upload';
import { CreateModal } from '@/components/create-assessment';
import { useMe } from '@/components/me-provider';
import { RoleGate } from '@/components/role-gate';
import { CountUp } from '@/components/swipe';
import { ErrorCard, Loading, useToast } from '@/components/ui';
import { STAGES, bucket, stage, useCourse, withCourse, type Batch, type FacultyCourse } from '@/lib/faculty';
import { useApi } from '@/lib/hooks';

interface O {
  totals: { open: number; submitted: number; marked: number; toPublish: number; check: number; grievances: number; marking: number; failed: number; copying: number; agree: number | null };
  actions: { kind: string; text: string; href: string; tone: 'g' | 'a' | 'r' | 'b' }[];
  batches: Batch[];
}
/** Donut colours per stage, as on the reference screen. */
const STAGE_COLOR: Record<string, string> = { open: 'var(--g)', draft: 'var(--ink3)', marking: 'var(--b)', ready: '#b48ef0', grievances: 'var(--r)', published: '#79c24f' };

/** Faculty dashboard (F-RPT-06): one course or all of them, chosen in the top bar. Every number opens the view behind it. */
export default function FacultyDashboard() { return <RoleGate role="faculty"><Dashboard /></RoleGate>; }

function Dashboard() {
  const { me } = useMe();
  const router = useRouter();
  const toast = useToast();
  const [course, setCourse] = useCourse();
  const courses = useApi<{ items: FacultyCourse[] }>('/v1/faculty/courses');
  const ov = useApi<O>(withCourse('/v1/faculty/overview', null, { courseId: course }));
  const [create, setCreate] = useState<string | null>(null);
  const [batch, setBatch] = useState(false);

  const all = courses.data?.items ?? [];
  const mine = course ? all.filter((c) => c.id === course) : all;
  const one = course ? mine[0] ?? null : null;
  const b = ov.data?.batches ?? [];
  const live = b.filter((x) => x.status !== 'draft');
  const t = ov.data?.totals;
  const h = new Date().getHours();
  const link = (path: string, extra: Record<string, string | null> = {}) => withCourse(path, course, extra);
  const students = mine.reduce((n, c) => n + c.students, 0);
  const sections = mine.flatMap((c) => c.sections.map((s) => ({ ...s, course: c.code })));
  const counts = Object.fromEntries(STAGES.map(([k]) => [k, b.filter((x) => bucket(x) === k).length])) as Record<string, number>;
  const notIn = live.filter((x) => bucket(x) === 'open' && x.mode !== 'team' && x.students > x.submitted);
  const aiRows = live.filter((x) => x.marked || x.marking || x.failed).sort((x, y) => (y.check + y.failed) - (x.check + x.failed)).slice(0, 3);

  const donut = STAGES.map(([k, l]) => ({ label: l, value: counts[k] ?? 0, color: STAGE_COLOR[k] ?? 'var(--ink3)', href: link('/faculty/assessments', { stage: k }) }));
  // Open first, as on the reference screen.
  const donutParts = [...donut.filter((d) => d.label === 'Open'), ...donut.filter((d) => d.label !== 'Open')];

  return (
    <main className="wrap">
      <div className="xhero rise"><div>
        <span className="eye">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}{one ? ` · ${one.programme} · ${one.term}` : ''}</span>
        <h1>{h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, {me.user.name} <span aria-hidden>👋</span></h1>
        <p className="sub">{one ? `Here’s what’s happening in ${one.code} ${one.name}.` : 'Here’s what’s happening across your courses.'}</p></div>
      </div>

      {courses.loading && !courses.data && <Loading />}
      {courses.error && <ErrorCard error={courses.error} retry={courses.reload} />}
      {courses.data && !all.length && <div className="card" data-testid="no-courses"><b>No courses yet</b><p className="sub">Your programme office has not assigned you a course this term.</p></div>}
      {ov.error && <ErrorCard error={ov.error} retry={ov.reload} />}

      {all.length > 0 && (
        <>
          {/* Stat tiles: each one opens the list behind the number. What needs you is in the bell. */}
          <div className="xtiles rise" style={{ ['--n' as string]: 5 }} data-testid="dash-tiles">
            <Tile on href={link('/faculty/reports', { tab: 'students' })} icon="people" n={students} label="Students" sub={`Across ${sections.length} section${sections.length === 1 ? '' : 's'}`} />
            <Tile href={link('/faculty/assessments', { stage: 'open' })} icon="layers" n={t?.submitted} label="Submissions" sub={`${t?.open ?? 0} assessment${t?.open === 1 ? '' : 's'} open`} />
            <Tile href={link('/faculty/assessments', { stage: 'marking' })} icon="sparkle" n={t?.marked} label="Marked by AI" sub={t ? (t.marking ? `${t.marking} marking now · ${t.check} to check` : `${t.check} to check`) : ''} />
            <Tile href={link('/faculty/assessments', { stage: 'ready' })} icon="send" n={t?.toPublish} label="Ready to publish" sub="Results hidden from students" tone={t?.toPublish ? 'var(--a)' : undefined} />
            <Tile href={link('/faculty/reports', { tab: 'grievances' })} icon="flag" n={t?.grievances} label="Open grievances" sub="Awaiting your action" tone={t?.grievances ? 'var(--r)' : undefined} />
          </div>

          <div className="grid g2 rise" style={{ animationDelay: '60ms', alignItems: 'stretch' }}>
            <section className="xpanel" data-testid="project-status">
              <div className="xph"><h2>Project status</h2><Link className="lnk2" href={link('/faculty/assessments')}>All assessments →</Link></div>
              <Donut parts={donutParts} total={b.length} label={b.length === 1 ? 'Project' : 'Projects'} />
            </section>
            <section className="xpanel" data-testid="ai-panel">
              <div className="xph"><h2>AI evaluations</h2>{t?.marking ? <span className="ms"><span className="livedot" /> {t.marking} marking now</span> : null}</div>
              {!t || !t.marked ? <p className="sub" style={{ margin: 0 }}>Nothing marked yet. AI marking starts at each assessment’s deadline.</p> : (
                <div className="meters">
                  <Meter pct={t.agree} label="Models agree" sub="Within 1 mark, per criterion" />
                  <Meter pct={Math.round(((t.marked - t.check) / t.marked) * 100)} label="Clear without review" sub={`${t.check} marked “Check”`} />
                </div>
              )}
              {aiRows.length > 0 && <div className="alist">{aiRows.map((x) => (
                <Link key={x.id} href={`/faculty/assessments/${x.id}/insights?tab=ai`} className="arow">
                  <span className="amain"><b>{x.title}</b><span className="ms">{x.marked} marked{x.marking ? ` · ${x.marking} in progress` : ''}{x.check ? ` · ${x.check} Check` : ''}{x.failed ? ` · ${x.failed} failed` : ''}{x.copying ? ` · ${x.copying} copying` : ''}</span></span>
                  <Icon n="arrow" s={16} />
                </Link>
              ))}</div>}
            </section>
          </div>

          <div className={one ? 'dcol' : 'grid g2'} style={{ alignItems: 'stretch', gap: 16 }}>
            <section className="xpanel rise" style={{ animationDelay: '120ms' }} data-testid="students-panel">
              <div className="xph"><h2>Course-wise students</h2><span className="acts" style={{ display: 'flex', gap: 14, alignItems: 'center' }}><button className="lnk2" onClick={() => setBatch(true)}>+ Add a batch</button><Link className="lnk2" href={link('/faculty/reports', { tab: 'students' })}>Every student →</Link></span></div>
              {!sections.length ? <p className="sub" style={{ margin: 0 }}>No students yet. <button className="lnk" onClick={() => setBatch(true)}>Add a batch</button></p> : (
                <div className="dcol" style={{ gap: 4 }}>{sections.map((s) => (
                  <div key={`${s.course}-${s.name}`} className="xsecrow"><span className="xico" style={{ width: 34, height: 34 }}><Icon n="cap" s={17} /></span><span style={{ flex: 1 }}><b>{s.name}</b><span className="ms"> · {s.course}</span></span><b className="mono">{s.students}</b></div>
                ))}</div>
              )}
              {notIn.length > 0 && <>
                <span className="eye">Not submitted yet</span>
                <div className="alist">{notIn.map((x) => (
                  <Link key={x.id} href={`/faculty/assessments/${x.id}/students`} className="arow">
                    <span className="amain"><b>{x.students - x.submitted} of {x.students}</b><span className="ms">{x.title}</span></span>
                    <span className="sbar amini"><i style={{ width: `${Math.min(100, ((x.students - x.submitted) / x.students) * 100)}%`, background: 'var(--g)' }} /></span>
                    <span className="abtn">Nudge</span>
                  </Link>
                ))}</div>
              </>}
            </section>

            {!one ? (
              <section className="xpanel rise" style={{ animationDelay: '160ms' }}>
                <div className="xph"><h2>Your courses</h2><Link className="lnk2" href="/faculty/settings">Manage courses →</Link></div>
                <div className="alist">{all.map((c) => {
                  const cb = b.filter((x) => x.courseId === c.id);
                  const pub = cb.reduce((n, x) => n + x.unreleased, 0), gr = cb.reduce((n, x) => n + x.grievancesOpen, 0);
                  const liveN = cb.filter((x) => x.status !== 'draft').length;
                  return (
                    <div key={c.id} className="arow" data-testid="course-row">
                      <button className="amain lnkrow" onClick={() => setCourse(c.id)} aria-label={`Open the ${c.code} dashboard`}>
                        <b>{c.code} {c.name}</b>
                        <span className="ms">{c.students} students · {liveN} live assessment{liveN === 1 ? '' : 's'}{OUTCOMES_ENABLED ? ` · ${c.cos.total ? `${c.cos.total} outcomes` : 'no outcomes yet'}` : ''}</span>
                      </button>
                      {pub > 0 && <span className="pill a">{pub} to publish</span>}
                      {gr > 0 && <span className="pill r">{gr} grievance{gr > 1 ? 's' : ''}</span>}
                      <button className="btn" onClick={() => setCourse(c.id)}>Open</button>
                    </div>
                  );
                })}</div>
              </section>
            ) : (
              <section className="xpanel rise course" style={{ animationDelay: '160ms' }} data-testid="course-card">
                <div className="xph">
                  <div><h2>Assessments in {one.code}</h2><span className="ms">{one.students} students · {one.sections.map((s) => s.name).join(', ') || 'no batch yet'}</span></div>
                  <div className="acts">
                    {OUTCOMES_ENABLED && <Link className="btn" href={`/faculty/settings?tab=outcomes&course=${one.id}`}>{one.cos.total ? 'Course outcomes' : 'Set up outcomes'}</Link>}
                    <button className="btn p" onClick={() => setCreate(one.id)}>+ Assessment</button>
                  </div>
                </div>
                {!ov.data ? <Loading /> : !b.length ? (
                  <p className="sub" style={{ margin: 0 }}>No assessments yet. <button className="lnk" onClick={() => setCreate(one.id)}>Create the first one</button>. Upload your brief and the AI fills it in.</p>
                ) : (
                  <div className="alist">{[...b].sort((x, y) => (x.status === 'draft' ? 1 : 0) - (y.status === 'draft' ? 1 : 0) || (y.dueAt ?? '').localeCompare(x.dueAt ?? '')).map((x) => {
                    const s = stage(x);
                    return (
                      <div key={x.id} className="arow" data-testid="course-assessment">
                        <Link href={x.status === 'draft' ? `/faculty/assessments/${x.id}` : `/faculty/assessments/${x.id}/insights`} className="amain"><b>{x.title}</b><span className="ms">{s.line}</span></Link>
                        {x.status !== 'draft' && x.students > 0 && <span className="sbar amini" title={`${x.submitted} of ${x.students} submitted`}><i style={{ width: `${Math.min(100, (x.submitted / x.students) * 100)}%`, background: 'var(--g)' }} /></span>}
                        <span className={`pill ${s.pill[0]}`}>{s.pill[1]}</span>
                        <Link className={`btn ${s.cta[2] ? 'p' : ''}`} href={s.cta[1]}>{s.cta[0]}</Link>
                      </div>
                    );
                  })}</div>
                )}
              </section>
            )}
          </div>
        </>
      )}

      {create && courses.data && <CreateModal courses={all} initial={create} onClose={() => setCreate(null)} onCreated={(id) => router.push(`/faculty/assessments/${id}`)} />}
      {batch && courses.data && <BatchUpload courses={one ? [one, ...all.filter((c) => c.id !== one.id)] : all} onClose={() => setBatch(false)} onDone={(n) => { setBatch(false); toast(`${n} ${n === 1 ? 'student' : 'students'} added and emailed`); courses.reload(); }} />}
    </main>
  );
}

function Tile({ href, n, label, sub, tone, icon, on }: { href: string; n: number | undefined; label: string; sub: string; tone?: string; icon: string; on?: boolean }) {
  return (
    <Link href={href} className={`xtile ${on ? 'on' : ''}`} aria-label={`${label}: ${n ?? '—'}. ${sub}`} style={{ alignItems: 'flex-start' }}>
      <span className="xico"><Icon n={icon} s={20} /></span>
      <span><b className="mono" style={tone ? { color: tone } : undefined}>{n == null ? '—' : <CountUp to={n} />}</b><span className="lab">{label}</span><span className="ms">{sub}</span></span>
    </Link>
  );
}
