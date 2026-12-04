import type { Role } from './roles';

/**
 * Single source of truth for RBAC (docs/rules/rbac-permissions.md).
 * Used by the API guard and by web UI gating. Scope checks (own programme,
 * own course, own submission) happen in the API on top of this matrix.
 * TA and Institution Admin are out of scope for now (decision 2 Dec 2026).
 */
export const PERMISSIONS = {
  'programme.manage': ['programme_admin'],
  'programme.view': ['programme_admin', 'faculty'],
  'roster.manage': ['programme_admin'],
  'roster.view': ['programme_admin', 'faculty'],
  'policy.manage': ['programme_admin'],
  'staff.manage': ['programme_admin'],
  'rubricTemplate.publish': ['programme_admin'],
  'assessment.manage': ['faculty'],
  /** Edit, archive, restore or delete a course they own (F-PROG-12). Creating courses stays with the programme admin. */
  'course.configure': ['faculty'],
  'assessment.publish': ['faculty'],
  'assessment.view': ['programme_admin', 'faculty', 'student'],
  'team.manage': ['faculty'],
  'team.join': ['student'],
  'submission.create': ['student'],
  'submission.track': ['programme_admin', 'faculty'],
  'nudge.send': ['faculty'],
  'grade.edit': ['faculty'],
  'grade.approve': ['faculty'],
  'grade.publish': ['faculty'],
  'grade.viewOwn': ['student'],
  'appeal.raise': ['student'],
  'appeal.answer': ['faculty'],
  'report.programme': ['programme_admin'],
  'audit.export': ['programme_admin'],
  'dev.outbox': ['programme_admin', 'faculty', 'student'],
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, action: Action): boolean {
  if (!role) return false;
  return (PERMISSIONS[action] as readonly Role[]).includes(role);
}
