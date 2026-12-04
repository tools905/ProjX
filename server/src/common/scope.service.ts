import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from './db';
import { ApiException, forbidden } from './errors';

/** Resolves what the caller may touch: the admin's programme, a faculty member's courses. */
@Injectable()
export class ScopeService {
  constructor(@Inject(DB) private db: Db) {}

  /** The programme this admin runs (one programme per admin). */
  async adminProgramme(u: AuthUser) {
    if (u.activeRole !== 'programme_admin') throw forbidden();
    const p = await this.db.programme.findUnique({ where: { adminId: u.id } });
    if (!p) throw new ApiException('NOT_FOUND', 'You are not the admin of any programme yet.', HttpStatus.NOT_FOUND);
    return p;
  }

  async activeTerm(programmeId: string) {
    return this.db.term.findFirst({ where: { programmeId, status: 'active' }, orderBy: { startsOn: 'desc' } })
      ?? this.db.term.findFirst({ where: { programmeId }, orderBy: { startsOn: 'desc' } });
  }

  /** Throws unless the caller can work on this course: the programme's admin, or faculty assigned to it. */
  async course(u: AuthUser, courseId: string) {
    const c = await this.db.course.findUnique({ where: { id: courseId }, include: { term: { include: { programme: true } }, staff: true } });
    if (!c) throw new ApiException('NOT_FOUND', 'Course not found.', HttpStatus.NOT_FOUND);
    const isAdmin = u.activeRole === 'programme_admin' && c.term.programme.adminId === u.id;
    const isStaff = u.activeRole === 'faculty' && c.staff.some((s) => s.userId === u.id);
    if (!isAdmin && !isStaff) throw forbidden('This course is not assigned to you.');
    return { course: c, isAdmin, isStaff };
  }

  /** A course this faculty member teaches. Used to filter dashboards by course (`?courseId=`). */
  async facultyCourse(u: AuthUser, courseId: string) {
    const r = await this.course(u, courseId);
    if (!r.isStaff) throw forbidden('This course is not assigned to you.');
    return r.course;
  }

  /**
   * A course this faculty member may configure (edit, archive, restore, delete): its owner,
   * or any assigned faculty when the programme admin has not named an owner.
   */
  async ownedCourse(u: AuthUser, courseId: string) {
    const c = await this.facultyCourse(u, courseId);
    const owner = c.staff.some((s) => s.isOwner);
    if (owner && !c.staff.some((s) => s.userId === u.id && s.isOwner)) throw forbidden('Only the course owner can change this course.');
    return c;
  }
}
