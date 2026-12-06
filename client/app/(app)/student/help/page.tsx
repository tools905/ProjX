'use client';
import Link from 'next/link';
import { RoleGate } from '@/components/role-gate';

const FAQS: [string, string][] = [
  ['When will I see my marks?', 'The AI marks your project as soon as you submit, then your faculty check the results and publish them. You get an email, and the mark shows under Grades.'],
  ['Can I change my work after submitting?', 'Yes, once, before the deadline: open the receipt and choose “Replace submission”. Until you submit again, your first version stays the active one.'],
  ['What if I submit late?', 'If your faculty accept late work, it is marked with the late penalty shown on the brief. The receipt says “Late”.'],
  ['A reason for my mark looks wrong. What can I do?', 'On your result, press “This reason looks wrong” under that criterion and say what was missed. Your faculty decide; if they agree, your project is marked again.'],
  ['Does the AI compare my work with others?', 'Yes. Projects with a lot of matching text are flagged for your faculty and may get a penalty. Your faculty make the final call.'],
];

/** Student help: how assessments work, how marking works, and common questions (Quick links on Home). */
export default function StudentHelp() {
  return (
    <RoleGate role="student">
      <main className="wrap" style={{ maxWidth: 860 }}>
        <div className="xhero rise"><div><h1>Help</h1><p className="sub">How assessments and marking work in ProjX.</p></div></div>
        <section id="guidelines" className="xpanel rise">
          <div className="xph"><h2>Assessment guidelines</h2></div>
          <ol className="ms" style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>Read the brief: what to build, what to submit and how it is marked. It is under <Link className="lnk" href="/student/assessments">Assessments</Link>.</li>
            <li>For team work, form or join a team first. Your team submits once, together.</li>
            <li>Upload every required item and confirm it is your own work. You get a receipt with a fingerprint of each file.</li>
            <li>Submit before the deadline. You can replace your submission once until then.</li>
          </ol>
        </section>
        <section id="marking" className="xpanel rise">
          <div className="xph"><h2>Rubric &amp; evaluation</h2></div>
          <p className="ms" style={{ margin: 0 }}>Each project is marked against the rubric your faculty set, one criterion at a time. Two AI models mark it separately; if they differ by more than one mark on a criterion, your faculty check it. Every mark comes with a reason and quotes from your own work. Your faculty can change any mark, and nothing is shown to you until they publish.</p>
        </section>
        <section id="faqs" className="xpanel rise">
          <div className="xph"><h2>FAQs</h2></div>
          {FAQS.map(([q, a]) => <details key={q} className="ms" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}><summary style={{ color: 'var(--ink)', fontWeight: 600, cursor: 'pointer' }}>{q}</summary><p style={{ margin: '8px 0 0' }}>{a}</p></details>)}
        </section>
      </main>
    </RoleGate>
  );
}
