'use client';
import { ROLE_LABEL, type Role } from '@projx/shared';
import { homeOf, useMe } from './me-provider';

/** Shows the no-access state unless the active role matches. */
export function RoleGate({ role, children }: { role: Role; children: React.ReactNode }) {
  const { me, switchRole, signOut } = useMe();
  if (me.activeRole === role) return <>{children}</>;
  return (
    <main className="wrap">
      <div className="card" role="alert" data-testid="forbidden">
        <span className="pill r">No access</span>
        <h1 style={{ marginTop: 12 }}>You can't open this page</h1>
        <p className="sub">This page is for the {ROLE_LABEL[role].toLowerCase()} role. You are signed in as {ROLE_LABEL[me.activeRole].toLowerCase()}.</p>
        <p className="sub" style={{ marginTop: 6 }}>You are signed in as <b>{me.user.name}</b>. A browser keeps one sign-in at a time, so signing in as someone in another tab changes it here too.</p>
        <div className="acts" style={{ justifyContent: 'flex-start', marginTop: 14 }}>
          {me.roles.includes(role) && <button className="btn p" onClick={() => switchRole(role)}>Switch to {ROLE_LABEL[role]}</button>}
          <a className={`btn ${me.roles.includes(role) ? '' : 'p'}`} href={homeOf(me.activeRole)}>Go to my home</a>
          <button className="btn" onClick={signOut}>Sign in as someone else</button>
        </div>
      </div>
    </main>
  );
}
