'use client';
import { ROLE_LABEL, type Role } from '@projx/shared';
import { useMe } from './me-provider';

/** Shows the no-access state unless the active role matches. */
export function RoleGate({ role, children }: { role: Role; children: React.ReactNode }) {
  const { me, switchRole } = useMe();
  if (me.activeRole === role) return <>{children}</>;
  return (
    <main className="wrap">
      <div className="card" role="alert" data-testid="forbidden">
        <span className="pill r">No access</span>
        <h1 style={{ marginTop: 12 }}>You can't open this page</h1>
        <p className="sub">This page is for the {ROLE_LABEL[role].toLowerCase()} role. You are signed in as {ROLE_LABEL[me.activeRole].toLowerCase()}.</p>
        {me.roles.includes(role) && <button className="btn p" style={{ marginTop: 14 }} onClick={() => switchRole(role)}>Switch to {ROLE_LABEL[role]}</button>}
      </div>
    </main>
  );
}
