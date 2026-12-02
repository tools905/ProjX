import { Body, Controller, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { coPutSchema } from '@projx/shared';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException, forbidden } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';

/** COs + CO-PO matrix (F-PROG-04). Faculty propose; the programme admin approves (not their own proposal). */
@Controller('v1/courses/:id/outcomes')
export class CourseOutcomesController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService) {}

  @Get()
  async get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { course, isAdmin } = await this.scope.course(u, id);
    const programme = course.term.programme;
    const pos = await this.db.outcome.findMany({ where: { programmeId: programme.id, version: programme.outcomeVersion }, orderBy: { position: 'asc' } });
    const cos = await this.db.courseOutcome.findMany({ where: { courseId: id }, orderBy: { position: 'asc' }, include: { poLinks: { include: { outcome: { select: { code: true } } } } } });
    // Links made under an older outcome version are shown against the current version's outcome with the same code.
    const current = new Map(pos.map((p) => [p.code, p.id]));
    const names = new Map((await this.db.user.findMany({ where: { id: { in: cos.flatMap((c) => [c.proposedBy, c.approvedBy]).filter(Boolean) as string[] } } })).map((x) => [x.id, x.name]));
    const pending = cos.filter((c) => c.status === 'proposed');
    return {
      course: { id: course.id, code: course.code, name: course.name, programme: programme.name },
      pos: pos.map((p) => ({ id: p.id, code: p.code, title: p.title, kind: p.kind })),
      cos: cos.map((c) => ({
        id: c.id, code: c.code, statement: c.statement, bloomLevel: c.bloomLevel, status: c.status,
        proposedBy: names.get(c.proposedBy ?? '') ?? null, approvedBy: names.get(c.approvedBy ?? '') ?? null, approvedAt: c.approvedAt,
        links: Object.fromEntries(c.poLinks.map((l) => [current.get(l.outcome.code), l.strength] as const).filter(([k]) => !!k)),
      })),
      canApprove: isAdmin && pending.length > 0 && pending.every((c) => c.proposedBy !== u.id),
      ownProposal: isAdmin && pending.some((c) => c.proposedBy === u.id),
      mode: isAdmin ? 'approve' : 'propose',
    };
  }

  /** Faculty saves become a proposal; admin saves are approved straight away. */
  @Put()
  async put(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { cos } = parse(coPutSchema, body);
    const { course, isAdmin } = await this.scope.course(u, id);
    const programme = course.term.programme;
    const poIds = new Set((await this.db.outcome.findMany({ where: { programmeId: programme.id, version: programme.outcomeVersion }, select: { id: true } })).map((p) => p.id));
    for (const c of cos) {
      if (Object.keys(c.links).some((k) => !poIds.has(k))) throw new ApiException('VALIDATION', `${c.code} links to an outcome that is not in this programme.`, HttpStatus.BAD_REQUEST);
    }
    const now = new Date();
    const status = isAdmin ? 'approved' : 'proposed';
    const existing = await this.db.courseOutcome.findMany({ where: { courseId: id }, select: { id: true, code: true } });
    const idOf = new Map(existing.map((e) => [e.code, e.id]));
    // Ids for new COs are generated here so outcomes and links go in one batched transaction.
    const ids = cos.map((c) => idOf.get(c.code) ?? crypto.randomUUID());
    const links = cos.flatMap((c, i) => Object.entries(c.links).map(([outcomeId, strength]) => ({ courseOutcomeId: ids[i], outcomeId, strength })));
    await this.db.$transaction([
      this.db.courseOutcome.deleteMany({ where: { courseId: id, code: { notIn: cos.map((c) => c.code) } } }),
      ...cos.map((c, i) => this.db.courseOutcome.upsert({
        where: { courseId_code: { courseId: id, code: c.code } },
        create: { id: ids[i], courseId: id, code: c.code, statement: c.statement, bloomLevel: c.bloomLevel ?? null, position: i, status, proposedBy: u.id, approvedBy: isAdmin ? u.id : null, approvedAt: isAdmin ? now : null },
        update: { statement: c.statement, bloomLevel: c.bloomLevel ?? null, position: i, status, proposedBy: isAdmin ? undefined : u.id, approvedBy: isAdmin ? u.id : null, approvedAt: isAdmin ? now : null },
      })),
      this.db.coPo.deleteMany({ where: { courseOutcomeId: { in: ids } } }),
      this.db.coPo.createMany({ data: links }),
    ]);
    return this.get(u, id);
  }

  @Post('approve')
  async approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { isAdmin } = await this.scope.course(u, id);
    if (!isAdmin) throw forbidden('Only the programme admin approves course outcomes.');
    const pending = await this.db.courseOutcome.findMany({ where: { courseId: id, status: 'proposed' }, include: { poLinks: true } });
    if (!pending.length) throw new ApiException('CONFLICT', 'Nothing is waiting for approval.', HttpStatus.CONFLICT);
    if (pending.some((c) => c.proposedBy === u.id)) throw forbidden('You cannot approve your own proposal.');
    const unmapped = pending.filter((c) => !c.poLinks.length);
    if (unmapped.length) throw new ApiException('VALIDATION', `${unmapped.map((c) => c.code).join(', ')} must map to at least one PO.`, HttpStatus.BAD_REQUEST);
    await this.db.courseOutcome.updateMany({ where: { courseId: id, status: 'proposed' }, data: { status: 'approved', approvedBy: u.id, approvedAt: new Date() } });
    return this.get(u, id);
  }
}
