'use client';
import { usePathname } from 'next/navigation';
import { ROLE_LABEL } from '@projx/shared';
import { NAV, SECTION_ROLE } from '@/lib/nav';
import { useMe } from './me-provider';

/** Placeholder for pages that get real content in a later milestone. Also enforces the section's role. */
export function SectionPage({ section }: { section: 'admin' | 'faculty' | 'student' }) {
  const { me, switchRole } = useMe();
  const path = usePathname();
  const need = SECTION_ROLE[section];

  if (me.activeRole !== need) {
    const holds = me.roles.includes(need);
    return (
      <main className="wrap">
        <div className="card" role="alert" data-testid="forbidden">
          <span className="pill r">No access</span>
          <h1 style={{ marginTop: 12 }}>You can't open this page</h1>
          <p className="sub">This page is for the {ROLE_LABEL[need].toLowerCase()} role. You are signed in as {ROLE_LABEL[me.activeRole].toLowerCase()}.</p>
          {holds && <button className="btn p" style={{ marginTop: 14 }} onClick={() => switchRole(need)}>Switch to {ROLE_LABEL[need]}</button>}
        </div>
      </main>
    );
  }
  const item = NAV[need].filter((n) => path === n.href || path.startsWith(n.href + '/')).sort((a, b) => b.href.length - a.href.length)[0];
  if (!item) return <main className="wrap"><div className="card"><h1>Page not found</h1><p className="sub">Use the menu to find what you need.</p></div></main>;
  return (
    <main className="wrap">
      <div className="head"><div><h1>{item.label}</h1><p className="sub">{item.blurb}</p></div></div>
      <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }} data-testid="empty-state">
        <span className="pill b">Coming in {item.milestone}</span>
        <h2 style={{ marginTop: 14 }}>Nothing here yet</h2>
        <p className="sub" style={{ maxWidth: 440, margin: '6px auto 0' }}>This page is part of milestone {item.milestone}. Welcome, {me.user.name.split(' ')[0] === 'Prof.' || me.user.name.split(' ')[0] === 'Dr.' ? me.user.name : me.user.name.split(' ')[0]}.</p>
      </div>
    </main>
  );
}
