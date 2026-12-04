export const ROLES = ['programme_admin', 'faculty', 'student'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  programme_admin: 'Programme admin',
  faculty: 'Faculty',
  student: 'Student',
};

/** Landing route per role (docs/build/web/M0-foundation.md). */
export const ROLE_HOME: Record<Role, string> = {
  programme_admin: '/admin',
  faculty: '/faculty',
  student: '/student',
};
