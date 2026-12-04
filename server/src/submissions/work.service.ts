import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException, forbidden } from '../common/errors';
import { env } from '../env';

export const BUCKET = 'submissions';
export const ist = (d: Date) => d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';
export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
export const first = (name: string) => name.split(' ')[0];

const assessmentInclude = {
  course: { include: { staff: { include: { user: true } } } },
  sections: true,
  deliverables: { where: { removedAt: null }, orderBy: { position: 'asc' } },
} satisfies Prisma.AssessmentInclude;
export type StudentAssessment = Prisma.AssessmentGetPayload<{ include: typeof assessmentInclude }>;

const teamInclude = {
  members: { include: { user: true }, orderBy: { joinedAt: 'asc' } },
  invites: { where: { status: 'pending' }, include: { invitee: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.TeamInclude;
export type FullTeam = Prisma.TeamGetPayload<{ include: typeof teamInclude }>;

/** Shared lookups for the student and faculty M3 controllers. Every scope rule lives here. */
@Injectable()
export class WorkService {
  readonly storage = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }).storage.from(BUCKET);
  constructor(@Inject(DB) private db: Db) {}

  /** A published assessment the student is enrolled for, plus the section they take it in. */
  async forStudent(u: AuthUser, id: string) {
    if (u.activeRole !== 'student') throw forbidden();
    // Both lookups at once: every round trip to the database costs ~200 ms.
    const [a, enrolment] = await Promise.all([
      this.db.assessment.findFirst({ where: { id, status: { in: ['published', 'closed'] } }, include: assessmentInclude }),
      this.db.enrolment.findFirst({ where: { userId: u.id, status: 'active', section: { assessments: { some: { assessmentId: id } } } } }),
    ]);
    if (!a || !enrolment) throw new ApiException('NOT_FOUND', 'This assessment is not available to you.', HttpStatus.NOT_FOUND);
    return { a, sectionId: enrolment.sectionId };
  }

  /** Faculty on the assessment's course. */
  async forFaculty(u: AuthUser, id: string) {
    const a = await this.db.assessment.findUnique({ where: { id }, include: assessmentInclude });
    if (!a) throw new ApiException('NOT_FOUND', 'Assessment not found.', HttpStatus.NOT_FOUND);
    if (u.activeRole !== 'faculty' || !a.course.staff.some((s) => s.userId === u.id)) throw forbidden('This assessment is not in one of your courses.');
    return a;
  }

  /** For background jobs: no caller to check. */
  forFacultyAny(id: string) { return this.db.assessment.findUniqueOrThrow({ where: { id }, include: assessmentInclude }); }

  teamOf(assessmentId: string, userId: string) {
    return this.db.team.findFirst({ where: { assessmentId, members: { some: { userId } } }, include: teamInclude });
  }

  team(id: string) { return this.db.team.findUnique({ where: { id }, include: teamInclude }); }

  /** Active students in the assessment's sections, with their section name. */
  async roster(a: StudentAssessment) {
    const rows = await this.db.enrolment.findMany({
      where: { status: 'active', sectionId: { in: a.sections.map((s) => s.sectionId) } },
      include: { user: true, section: true }, orderBy: { user: { name: 'asc' } },
    });
    return rows.map((r) => ({ user: r.user, sectionId: r.sectionId, section: r.section.name }));
  }

  /** The submission's people: the team's members, or the one student. */
  async people(s: { teamId: string | null; userId: string | null }): Promise<User[]> {
    if (s.teamId) return (await this.db.teamMember.findMany({ where: { teamId: s.teamId }, include: { user: true }, orderBy: { joinedAt: 'asc' } })).map((m) => m.user);
    return this.db.user.findMany({ where: { id: s.userId! } });
  }

  staffEmails(a: StudentAssessment) { return a.course.staff.map((s) => s.user); }

  /** Rejects changes to membership once teams are locked (BR-09). */
  assertUnlocked(a: { teamsLocked: boolean }) {
    if (a.teamsLocked) throw new ApiException('CONFLICT', 'Teams are locked. Ask your faculty if your team needs to change.', HttpStatus.CONFLICT);
  }
}
