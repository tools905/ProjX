'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ROLE_LABEL, type Role } from '@projx/shared';
import { withCourse } from '@/lib/faculty';
import { NAV } from '@/lib/nav';
import { COURSE_PAGES, CourseSwitcher } from './course-switcher';
import { Bell } from './bell';
import { Icon, Logo } from './icons';
import { useMe } from './me-provider';

const initials = (n: string) => n.replace(/^(Dr|Prof)\.\s+/, '').split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

/** Sidebar + 60px header, ported from the prototype's shell(). Becomes a bottom nav at ≤760px (CSS). */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, switchRole, signOut } = useMe();
  const path = usePathname();
  const [menu, setMenu] = useState<'bell' | 'avatar' | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    document.addEventListener('click', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, []);

  const nav = NAV[me.activeRole];
  const active = nav.filter((n) => path === n.href || path.startsWith(n.href + '/')).sort((a, b) => b.href.length - a.href.length)[0];
  const sub = ROLE_LABEL[me.activeRole];
  const faculty = me.activeRole === 'faculty';
  const switcher = faculty && COURSE_PAGES.includes(path);
  const course = useSearchParams().get('course'); // keep the chosen course when moving between faculty pages

  return (
    <div className="app">
      <aside className="side">
        <Link className="logo" href={nav[0].href}><Logo />ProjX</Link>
        <div className="org"><i>DU</i><div><b style={{ fontSize: 13 }}>{me.user.institution}</b><small>{sub}</small></div></div>
        <nav className="nav" aria-label="Main">
          {nav.map((n) => (
            <Link key={n.href} href={faculty && COURSE_PAGES.includes(n.href) ? withCourse(n.href, course) : n.href} className={active?.href === n.href ? 'on' : ''} aria-current={active?.href === n.href ? 'page' : undefined}>
              <Icon n={n.icon} />{n.label}
            </Link>
          ))}
        </nav>
        <div className="me"><span className="av">{initials(me.user.name)}</span><div>{me.user.name}<small>{sub}</small></div></div>
      </aside>
      <div className="main">
        <div className="bar60">
          <div className="crumb">{me.user.institution} <i>·</i> {active?.label ?? (path.startsWith('/student/viva-setup') ? 'Viva setup' : '')}</div>
          <div className="tr" ref={wrap}>
            {switcher && <Suspense fallback={null}><CourseSwitcher /></Suspense>}
            {me.roles.length > 1 ? (
              <label className="bdd inline"><span>Role</span>
                <select aria-label="Switch role" value={me.activeRole} onChange={(e) => switchRole(e.target.value as Role)}>
                  {me.roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              </label>
            ) : <span className="pill n" data-testid="role-label">{sub}</span>}
            {/* F-VIVA-06: Viva setup lives in the top bar for students (mic, camera, voice, and a dummy viva). */}
            {me.activeRole === 'student' && <Link className={`btn ${path.startsWith('/student/viva-setup') ? 'p' : ''}`} href="/student/viva-setup" data-testid="topbar-viva-setup" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Icon n="mic" s={16} />Viva setup</Link>}
            <Bell open={menu === 'bell'} onToggle={() => setMenu(menu === 'bell' ? null : 'bell')} onClose={() => setMenu(null)} />
            <span className="popwrap">
              <button className="avb" aria-label="Account menu" aria-expanded={menu === 'avatar'} onClick={() => setMenu(menu === 'avatar' ? null : 'avatar')}>{initials(me.user.name)}</button>
              {menu === 'avatar' && <div className="menu" role="menu" style={{ right: 16, top: 56 }}>
                <div className="mh"><b>{me.user.name}</b><small>{me.user.email}</small></div>
                <button role="menuitem" onClick={signOut}>Sign out</button></div>}
            </span>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
