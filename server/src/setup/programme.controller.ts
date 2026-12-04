import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { DEFAULT_POLICY, outcomesPutSchema, policySchema, templateSchema, type Policy } from '@projx/shared';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';

/** The admin's own programme: outcomes (F-PROG-01), policies (F-PROG-05/11), rubric templates (F-PROG-06). */
@Controller('v1/programme')
export class ProgrammeController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService) {}

  @Get()
  @Can('programme.manage')
  async get(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    const term = await this.scope.activeTerm(p.id);
    return { id: p.id, code: p.code, name: p.name, outcomeVersion: p.outcomeVersion, term };
  }

  // ---------- outcomes ----------
  @Get('outcomes')
  @Can('programme.manage')
  async outcomes(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    const items = await this.db.outcome.findMany({ where: { programmeId: p.id, version: p.outcomeVersion }, orderBy: { position: 'asc' } });
    return { version: p.outcomeVersion, locked: await this.outcomesLocked(p.id), items };
  }

  /**
   * Replace the outcome list. While no assessment is published in the active
   * term, edits apply in place; once locked, the save creates version N+1.
   */
  @Put('outcomes')
  @Can('programme.manage')
  async putOutcomes(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const { outcomes } = parse(outcomesPutSchema, body);
    const p = await this.scope.adminProgramme(u);
    const locked = await this.outcomesLocked(p.id);
    const version = locked ? p.outcomeVersion + 1 : p.outcomeVersion;
    if (locked) {
      // New version: copy the list, then carry CO-PO links over for every code that stays.
      const prev = await this.db.outcome.findMany({ where: { programmeId: p.id, version: p.outcomeVersion }, include: { coLinks: true } });
      const created = outcomes.map((o, i) => ({ id: crypto.randomUUID(), programmeId: p.id, version, kind: o.kind, code: o.code, title: o.title, description: o.description ?? null, position: i }));
      const links = created.flatMap((n) => (prev.find((x) => x.code === n.code)?.coLinks ?? []).map((l) => ({ courseOutcomeId: l.courseOutcomeId, outcomeId: n.id, strength: l.strength })));
      await this.db.$transaction([
        this.db.outcome.createMany({ data: created }),
        this.db.coPo.createMany({ data: links }),
        this.db.programme.update({ where: { id: p.id }, data: { outcomeVersion: version } }),
      ]);
      return this.outcomes(u);
    }
    const existing = await this.db.outcome.findMany({ where: { programmeId: p.id, version } });
    const keep = new Set(outcomes.map((o) => o.code));
    // One batched transaction: removed codes go (their CO-PO links cascade), kept codes update in place.
    await this.db.$transaction([
      this.db.outcome.deleteMany({ where: { programmeId: p.id, version, code: { notIn: [...keep] } } }),
      ...outcomes.map((o, i) => {
        const row = existing.find((e) => e.code === o.code);
        const data = { kind: o.kind, title: o.title, description: o.description ?? null, position: i };
        return row ? this.db.outcome.update({ where: { id: row.id }, data }) : this.db.outcome.create({ data: { ...data, code: o.code, programmeId: p.id, version } });
      }),
    ]);
    return this.outcomes(u);
  }

  /** Locked once an assessment is published in the programme's active term. */
  private async outcomesLocked(programmeId: string) {
    return (await this.db.assessment.count({ where: { status: { not: 'draft' }, course: { term: { programmeId, status: 'active' } } } })) > 0;
  }

  // ---------- policies ----------
  @Get('policy')
  @Can('programme.manage')
  async policy(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    const row = await this.db.programmePolicy.findFirst({ where: { programmeId: p.id }, orderBy: { version: 'desc' } });
    return { version: row?.version ?? 0, updatedAt: row?.createdAt ?? null, data: (row?.data as Policy) ?? DEFAULT_POLICY, defaults: DEFAULT_POLICY };
  }

  /** Saving creates a new version; published assessments keep the version they snapshot. */
  @Put('policy')
  @Can('policy.manage')
  async putPolicy(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const data = parse(policySchema, body);
    const p = await this.scope.adminProgramme(u);
    const last = await this.db.programmePolicy.findFirst({ where: { programmeId: p.id }, orderBy: { version: 'desc' } });
    await this.db.programmePolicy.create({ data: { programmeId: p.id, version: (last?.version ?? 0) + 1, data, createdBy: u.id } });
    return this.policy(u);
  }

  // ---------- rubric templates ----------
  @Get('templates')
  @Can('programme.manage')
  async templates(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    return { items: await this.db.rubricTemplate.findMany({ where: { programmeId: p.id }, orderBy: { createdAt: 'asc' } }) };
  }

  @Post('templates')
  @Can('rubricTemplate.publish')
  async createTemplate(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const t = parse(templateSchema, body);
    const p = await this.scope.adminProgramme(u);
    return this.db.rubricTemplate.create({ data: { ...t, programmeId: p.id } });
  }

  @Patch('templates/:id')
  @Can('rubricTemplate.publish')
  async updateTemplate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const t = parse(templateSchema, body);
    await this.ownTemplate(u, id);
    return this.db.rubricTemplate.update({ where: { id }, data: t });
  }

  @Delete('templates/:id')
  @Can('rubricTemplate.publish')
  async deleteTemplate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const t = await this.ownTemplate(u, id);
    if (t.usedCount > 0) throw new ApiException('CONFLICT', 'This template is in use. Unpublish it instead.', HttpStatus.CONFLICT);
    await this.db.rubricTemplate.delete({ where: { id } });
    return { ok: true };
  }

  private async ownTemplate(u: AuthUser, id: string) {
    const p = await this.scope.adminProgramme(u);
    const t = await this.db.rubricTemplate.findFirst({ where: { id, programmeId: p.id } });
    if (!t) throw new ApiException('NOT_FOUND', 'Template not found.', HttpStatus.NOT_FOUND);
    return t;
  }
}
