import { describe, expect, it } from 'vitest';
import { can, PERMISSIONS, ROLES } from './index';

describe('permission matrix', () => {
  it('denies everything without a role', () => {
    for (const a of Object.keys(PERMISSIONS)) expect(can(null, a as never)).toBe(false);
  });
  it('only faculty approve and publish grades', () => {
    for (const r of ROLES) {
      expect(can(r, 'grade.approve')).toBe(r === 'faculty');
      expect(can(r, 'grade.publish')).toBe(r === 'faculty');
    }
  });
  it('students submit; staff do not', () => {
    expect(can('student', 'submission.create')).toBe(true);
    expect(can('faculty', 'submission.create')).toBe(false);
    expect(can('programme_admin', 'submission.create')).toBe(false);
  });
  it('faculty configure their courses; only the programme admin creates them', () => {
    for (const r of ROLES) {
      expect(can(r, 'course.configure')).toBe(r === 'faculty');
      expect(can(r, 'programme.manage')).toBe(r === 'programme_admin');
    }
  });
  it('only programme admin manages rosters and staff', () => {
    for (const r of ROLES) {
      expect(can(r, 'roster.manage')).toBe(r === 'programme_admin');
      expect(can(r, 'staff.manage')).toBe(r === 'programme_admin');
    }
  });
});
