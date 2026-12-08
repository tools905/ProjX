import { Body, Controller, Delete, Get, HttpStatus, Inject, Logger, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { assessmentBasicsSchema, courseFilterSchema, DEFAULT_DELIVERABLES, DEFAULT_VIVA, autoOutcomes, deliverablesPutSchema, marksFor, rubricPutSchema, vivaSchema, type DeliverableInput } from '@projx/shared';
import type { Prisma } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';
import { env } from '../env';
import { AssessmentsService, full, type FullAssessment } from './assessments.service';
import { TruthService } from '../evaluation/truth.service';

const BUCKET = 'submissions';
const date = (d: Date | null) => (d ? d.toISOString() : null);

/** Faculty assessment builder (F-ASMT-01..03, F-RUB-01/03, F-VIVA-01). */
@Controller('v1')
export class AssessmentsController {
  private log = new Logger('Assessments');
  private sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  constructor(@Inject(DB) private db: Db, @Inject(AssessmentsService) private svc: AssessmentsService,
    @Inject(ScopeService) private scope: ScopeService, @Inject(EmailService) private email: EmailService,
    @Inject(TruthService) private truth: TruthService) {}

  @Get('faculty/assessments')
  @Can('assessment.manage')
  async list(@CurrentUser() u: AuthUser, @Query() q: unknown) {
    const { courseId } = parse(courseFilterSchema, q ?? {});
    if (courseId) await this.scope.facultyCourse(u, courseId);
    const rows = await this.db.assessment.findMany({
      where: { course: { staff: { some: { userId: u.id } }, term: { status: 'active' }, archivedAt: null }, ...(courseId ? { courseId } : {}) },
      include: { _count: { select: { submissions: { where: { versions: { some: {} } } } } }, course: { select: { code: true, name: true } }, sections: { include: { section: { include: { _count: { select: { enrolments: { where: { status: 'active' } } } } } } } } },
      orderBy: [{ dueAt: 'asc' }],
    });
    const rank = { published: 0, draft: 1, closed: 2 } as const; // live work first, then drafts, then closed
    rows.sort((x, y) => rank[x.status] - rank[y.status]);
    return {
      items: rows.map((a) => ({
        id: a.id, courseId: a.courseId, title: a.title, kind: a.kind, status: a.status, mode: a.mode, dueAt: date(a.dueAt), course: `${a.course.code} ${a.course.name}`,
        sections: a.sections.map((s) => s.section.name), students: a.sections.reduce((n, s) => n + s.section._count.enrolments, 0),
        submitted: a._count.submissions, teams: a.mode === 'team',
      })),
    };
  }

  @Post('assessments')
  @Can('assessment.manage')
  async create(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const { courseId, title } = parse(z.object({ courseId: z.string().uuid(), title: z.string().trim().min(3).max(120).optional() }), body);
    const { course, isStaff } = await this.scope.course(u, courseId);
    if (!isStaff) throw new ApiException('FORBIDDEN', 'Only faculty on this course can create assessments.', HttpStatus.FORBIDDEN);
    // No sections are chosen by default: faculty pick the batch, so nobody is emailed by mistake.
    const a = await this.db.assessment.create({
      data: { courseId, title: title ?? `${course.code} assessment`, createdBy: u.id, viva: DEFAULT_VIVA,
        deliverables: { create: DEFAULT_DELIVERABLES.map((d, i) => ({ position: i, kind: d.kind, label: d.label, help: d.help, required: d.required, config: d.config })) } },
    });
    return { id: a.id };
  }

  /** Everything the builder needs in one call. */
  @Get('assessments/:id')
  @Can('assessment.manage')
  async get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.svc.own(u, id);
    return this.view(a);
  }

  private async view(a: FullAssessment) {
    const programme = a.course.term.programme;
    const [allSections, cos, templates, policy, revisions] = await Promise.all([
      this.db.section.findMany({ where: { courseId: a.courseId }, include: { _count: { select: { enrolments: { where: { status: 'active' } } } } }, orderBy: { name: 'asc' } }),
      this.db.courseOutcome.findMany({ where: { courseId: a.courseId }, orderBy: { position: 'asc' }, include: { poLinks: { include: { outcome: true } } } }),
      this.db.rubricTemplate.findMany({ where: { programmeId: programme.id, published: true }, orderBy: { name: 'asc' } }),
      this.svc.policy(programme.id),
      this.db.rubricRevision.count({ where: { assessmentId: a.id } }),
    ]);
    return {
      id: a.id, title: a.title, kind: a.kind, mode: a.mode, teamMin: a.teamMin, teamMax: a.teamMax, teamLockAt: date(a.teamLockAt),
      opensAt: date(a.opensAt), dueAt: date(a.dueAt), latePolicy: a.latePolicy, brief: a.brief, weightPct: a.weightPct, status: a.status,
      publishedAt: date(a.publishedAt), viva: this.svc.viva(a), revisions,
      course: { id: a.course.id, code: a.course.code, name: a.course.name },
      term: { startsOn: a.course.term.startsOn.toISOString().slice(0, 10), endsOn: a.course.term.endsOn.toISOString().slice(0, 10) },
      sections: allSections.map((s) => ({ id: s.id, name: s.name, students: s._count.enrolments, chosen: a.sections.some((x) => x.sectionId === s.id) })),
      totalMarks: Math.round(a.criteria.reduce((n, c) => n + c.marks, 0) * 100) / 100,
      criteria: a.criteria.map((c, _, all) => ({ id: c.id, name: c.name, description: c.description, marks: c.marks, courseOutcomeId: c.courseOutcomeId, levels: c.levels, guide: c.guide ?? {},
        weightPct: Math.round((c.marks / (all.reduce((n, x) => n + x.marks, 0) || 1)) * 10000) / 100 })),
      understanding: a.understanding ?? {}, similarityThreshold: a.similarityThreshold, similarityPenaltyPct: a.similarityPenaltyPct,
      cos: cos.map((c) => ({ id: c.id, code: c.code, statement: c.statement, status: c.status, pos: c.poLinks.sort((x, y) => y.strength - x.strength).map((l) => ({ code: l.outcome.code, weightPct: l.strength })) })),
      templates: templates.map((t) => ({ id: t.id, name: t.name, criteria: t.criteria })),
      crossSectionTeams: a.crossSectionTeams, autoNudges: a.autoNudges,
      deliverables: a.deliverables.map((d) => ({ id: d.id, kind: d.kind, label: d.label, help: d.help, required: d.required, config: d.config })),
      deliverableRevisions: await this.db.deliverableRevision.count({ where: { assessmentId: a.id } }),
      exclusions: a.exclusions.map((e) => ({ id: e.id, name: e.name, size: e.size, sha256: e.sha256.slice(0, 12) })),
      policy: { lateDefault: policy.data.late, languages: policy.data.languages.enabled },
      issues: await this.svc.issues(a),
    };
  }

  /** Step 1. Drafts accept anything; after publish only dates, brief and weight can change. */
  @Patch('assessments/:id')
  @Can('assessment.manage')
  async patch(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const v = parse(assessmentBasicsSchema, body);
    const a = await this.svc.own(u, id);
    if (a.status !== 'draft') {
      const blocked = Object.keys(v).filter((k) => !['opensAt', 'dueAt', 'brief', 'weightPct', 'teamLockAt', 'crossSectionTeams', 'autoNudges'].includes(k));
      if (blocked.length) throw new ApiException('CONFLICT', 'After publishing you can change dates, the brief and the weight. Use “Edit rubric” for rubric changes.', HttpStatus.CONFLICT);
    }
    const { sectionIds, ...rest } = v;
    const data = Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, ['opensAt', 'dueAt', 'teamLockAt'].includes(k) && x ? new Date(x as string) : x]));
    if (v.mode === 'individual') Object.assign(data, { teamMin: null, teamMax: null, teamLockAt: null });
    if (v.mode === 'team' && !a.teamMax && v.teamMax === undefined) Object.assign(data, { teamMin: 4, teamMax: 4 });
    // One fixed team size (4 Dec 2026): teams have exactly this many members, so min and max are the same number.
    if (v.teamMax != null) Object.assign(data, { teamMin: v.teamMax, teamMax: v.teamMax });
    const ops: Promise<unknown>[] = [this.db.assessment.update({ where: { id }, data })];
    if (sectionIds) {
      const valid = (await this.db.section.findMany({ where: { courseId: a.courseId, id: { in: sectionIds } } })).map((s) => s.id);
      await this.db.$transaction([
        this.db.assessmentSection.deleteMany({ where: { assessmentId: id } }),
        this.db.assessmentSection.createMany({ data: valid.map((sectionId) => ({ assessmentId: id, sectionId })) }),
      ]);
    }
    await Promise.all(ops);
    return this.view(await this.svc.own(u, id));
  }

  /** Step 2. Full replace. After publish a reason is required and the change is kept as a revision. */
  @Put('assessments/:id/rubric')
  @Can('assessment.manage')
  async rubric(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { totalMarks, criteria: rows, reason } = parse(rubricPutSchema, body);
    const a = await this.svc.own(u, id);
    // Weightage-based (4 Dec 2026): each criterion's marks come from the total and its weightage.
    // Criteria left without a course outcome are mapped to the course's COs automatically (and so to their POs).
    const courseCos = await this.db.courseOutcome.findMany({ where: { courseId: a.courseId, status: 'approved' }, orderBy: { position: 'asc' } });
    const criteria = autoOutcomes(rows, courseCos).map((c) => ({ ...c, marks: marksFor(totalMarks, c.weightPct) }));
    const coIds = new Set((await this.db.courseOutcome.findMany({ where: { courseId: a.courseId }, select: { id: true } })).map((c) => c.id));
    if (criteria.some((c) => c.courseOutcomeId && !coIds.has(c.courseOutcomeId))) throw new ApiException('VALIDATION', 'A criterion uses an outcome from another course.', HttpStatus.BAD_REQUEST);
    const ops = [];
    if (a.status !== 'draft') {
      if (!reason) throw new ApiException('VALIDATION', 'Students can already see this rubric. Say why you are changing it.', HttpStatus.BAD_REQUEST);
      const total = criteria.reduce((s, c) => s + c.marks, 0);
      if (total < 1 || total > 100) throw new ApiException('VALIDATION', `Marks add up to ${total}. The total must be between 1 and 100.`, HttpStatus.BAD_REQUEST);
      const strip = (c: { name: string; marks: number; courseOutcomeId: string | null }) => ({ name: c.name, marks: c.marks, courseOutcomeId: c.courseOutcomeId });
      ops.push(this.db.rubricRevision.create({ data: { assessmentId: id, reason, before: a.criteria.map(strip), after: criteria.map(strip), createdBy: u.id } }));
    }
    await this.db.$transaction([
      this.db.rubricCriterion.deleteMany({ where: { assessmentId: id } }),
      this.db.rubricCriterion.createMany({ data: criteria.map((c, i) => ({ assessmentId: id, position: i, name: c.name, description: c.description, marks: c.marks, courseOutcomeId: c.courseOutcomeId, levels: c.levels ?? undefined,
        guide: (a.criteria.find((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase())?.guide ?? undefined) as object | undefined })) }),
      ...ops,
    ]);
    return this.view(await this.svc.own(u, id));
  }

  /**
   * "What to submit" (step 1). Full replace keyed by item id. After publish a reason is required (audited, kept as a revision);
   * removed items are hidden, not deleted, and a newly required item flags existing submissions as "needs update" and emails the students.
   */
  @Put('assessments/:id/deliverables')
  @Can('assessment.manage')
  async deliverables(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { items, reason } = parse(deliverablesPutSchema, body);
    const a = await this.svc.own(u, id);
    const live = a.status !== 'draft';
    if (live && !reason) throw new ApiException('VALIDATION', 'Students can already see this list. Say why you are changing it.', HttpStatus.BAD_REQUEST);
    const current = new Map(a.deliverables.map((d) => [d.id, d]));
    if (items.some((i) => i.id && !current.has(i.id))) throw new ApiException('VALIDATION', 'An item belongs to another assessment.', HttpStatus.BAD_REQUEST);
    const keep = new Set(items.map((i) => i.id).filter(Boolean));
    const now = new Date();
    const newlyRequired: string[] = [];
    await this.db.$transaction(async (tx) => {
      for (const d of a.deliverables) if (!keep.has(d.id)) {
        if (live) await tx.deliverableItem.update({ where: { id: d.id }, data: { removedAt: now } });
        else await tx.deliverableItem.delete({ where: { id: d.id } });
      }
      for (const [i, item] of items.entries()) {
        const data = { position: i, kind: item.kind, label: item.label, help: item.help, required: item.required, config: item.config };
        if (item.id) {
          const before = current.get(item.id)!;
          if (before.kind !== item.kind) throw new ApiException('VALIDATION', `“${item.label}” cannot change type. Remove it and add a new item.`, HttpStatus.BAD_REQUEST);
          if (item.required && !before.required) newlyRequired.push(item.id);
          await tx.deliverableItem.update({ where: { id: item.id }, data });
        } else {
          const created = await tx.deliverableItem.create({ data: { ...data, assessmentId: id } });
          if (item.required) newlyRequired.push(created.id);
        }
      }
      if (live) {
        const strip = (d: { label: string; kind: string; required: boolean }) => ({ label: d.label, kind: d.kind, required: d.required });
        await tx.deliverableRevision.create({ data: { assessmentId: id, reason: reason!, before: a.deliverables.map(strip), after: items.map((x) => strip(x as DeliverableInput)), createdBy: u.id } });
      }
    });
    let flagged = 0;
    if (live && newlyRequired.length) flagged = await this.flagNeedsUpdate(a, newlyRequired);
    return { ...(await this.view(await this.svc.own(u, id))), flagged };
  }

  /** Submitted work that lacks a now-required item: mark "needs update" and email everyone on it. */
  private async flagNeedsUpdate(a: FullAssessment, itemIds: string[]) {
    const subs = await this.db.submission.findMany({ where: { assessmentId: a.id, versions: { some: {} } }, include: { versions: { orderBy: { number: 'desc' }, take: 1 } } });
    const items = await this.db.deliverableItem.findMany({ where: { id: { in: itemIds } } });
    let n = 0;
    for (const s of subs) {
      const v = s.versions[0]!;
      const have = new Set([...(v.files as { itemId: string }[]).map((f) => f.itemId), ...(v.answers as { itemId: string }[]).map((x) => x.itemId)]);
      const missing = items.filter((i) => !have.has(i.id));
      if (!missing.length) continue;
      n++;
      await this.db.submission.update({ where: { id: s.id }, data: { needsUpdate: true } });
      const people = s.teamId ? (await this.db.teamMember.findMany({ where: { teamId: s.teamId }, include: { user: true } })).map((m) => m.user) : await this.db.user.findMany({ where: { id: s.userId! } });
      for (const p of people) await this.email.send(p.email, 'submission.needs_update', `Update needed: ${a.title}`, [
        `Hello ${p.name.split(' ')[0]},`, `Your faculty now asks for: ${missing.map((m) => m.label).join(', ')}.`,
        'Your earlier submission still counts. Please add this and submit again before the due date.',
      ], { label: 'Update my submission', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}/submit` });
    }
    return n;
  }

  /** Step 3. Locked after publish. */
  @Put('assessments/:id/viva')
  @Can('assessment.manage')
  async viva(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const v = parse(vivaSchema, body);
    const a = await this.svc.own(u, id);
    if (a.status !== 'draft') throw new ApiException('CONFLICT', 'Viva settings are locked once students can see the assessment.', HttpStatus.CONFLICT);
    // Settings saved without a question list keep the questions read from the faculty's document.
    const bank = v.bank ?? (a.viva as { bank?: string[] } | null)?.bank;
    await this.db.assessment.update({ where: { id }, data: { viva: { ...v, ...(bank ? { bank } : {}) } } });
    return this.view(await this.svc.own(u, id));
  }

  @Post('assessments/:id/exclusions')
  @Can('assessment.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  async addExclusion(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new ApiException('VALIDATION', 'Choose a file.', HttpStatus.BAD_REQUEST);
    await this.svc.own(u, id);
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const path = `assessments/${id}/exclusions/${sha256}-${file.originalname.replace(/[^\w.\-]+/g, '_')}`;
    const { error } = await this.sb.storage.from(BUCKET).upload(path, file.buffer, { contentType: file.mimetype || 'application/octet-stream', upsert: true });
    if (error) throw new ApiException('INTERNAL', `Upload failed: ${error.message}`, HttpStatus.BAD_GATEWAY);
    await this.db.exclusionFile.create({ data: { assessmentId: id, name: file.originalname, path, size: file.size, sha256, uploadedBy: u.id } });
    return this.view(await this.svc.own(u, id));
  }

  @Delete('assessments/:id/exclusions/:fileId')
  @Can('assessment.manage')
  async delExclusion(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    await this.svc.own(u, id);
    const f = await this.db.exclusionFile.findFirst({ where: { id: fileId, assessmentId: id } });
    if (f) { await this.sb.storage.from(BUCKET).remove([f.path]); await this.db.exclusionFile.delete({ where: { id: f.id } }); }
    return this.view(await this.svc.own(u, id));
  }

  /**
   * Publish: blocked by any issue; freezes the source of truth, snapshots the policy and emails every student in the
   * chosen sections. The status only changes once the source of truth is saved, and a failing email never undoes or
   * fails the publish (the outbox keeps the log).
   */
  @Post('assessments/:id/publish')
  @Can('assessment.publish')
  async publish(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    let a = await this.svc.own(u, id);
    if (a.status !== 'draft') throw new ApiException('CONFLICT', 'This assessment is already published.', HttpStatus.CONFLICT);
    // Required (7 Dec 2026): a due date and at least one section or batch of the course. Never filled in for the faculty.
    {
      const missing: { step: number; message: string }[] = [];
      if (!a.sections.length) missing.push({ step: 1, message: 'Choose who gets this: at least one section or batch of the course.' });
      if (!a.dueAt) missing.push({ step: 1, message: 'Set a due date.' });
      else if (a.dueAt <= new Date()) missing.push({ step: 1, message: 'The due date has passed. Pick a later one.' });
      else if (a.opensAt && a.dueAt <= a.opensAt) missing.push({ step: 1, message: 'The due date must be after the open date.' });
      if (missing.length) throw new ApiException('VALIDATION', 'Set a due date and choose who gets this before publishing.', HttpStatus.BAD_REQUEST, { issues: missing });
    }
    // Anything else left empty gets a working default: opens now, teams lock a day before the deadline.
    {
      const fill: Prisma.AssessmentUpdateInput = {};
      const now = new Date(), end = new Date(a.course.term.endsOn); end.setUTCHours(23, 59, 59, 999);
      const opens = a.opensAt ?? now;
      // A due date that is missing, already past, or before the open date (e.g. read from an old brief) becomes 14 days after opening.
      const due = a.dueAt!; // checked above: a due date is required
      if (!a.opensAt) fill.opensAt = opens;
      if (a.mode === 'team' && a.teamLockAt && a.teamLockAt >= due) fill.teamLockAt = new Date(Math.max(opens.getTime(), due.getTime() - 864e5));
      if (a.mode === 'team' && !a.teamMax) Object.assign(fill, { teamMin: 4, teamMax: 4 });
      if (a.mode === 'team' && !a.teamLockAt) fill.teamLockAt = new Date(Math.max(opens.getTime(), due.getTime() - 864e5));
      if (Object.keys(fill).length) { await this.db.assessment.update({ where: { id }, data: fill }); a = await this.svc.own(u, id); }
    }
    // Nothing is mandatory (4 Dec 2026): the checklist is advice shown to faculty, it never blocks publishing.
    const issues = await this.svc.issues(a);
    const policy = await this.svc.policy(a.course.term.programmeId);
    try { await this.truth.freeze(id, 'Published', u.id); } // the source of truth every evaluation reads
    catch (e) { if ((e as { code?: string }).code === 'P2002') throw new ApiException('CONFLICT', 'This assessment is already being published.', HttpStatus.CONFLICT); throw e; }
    // Only one request can move a draft to published (a double click must not email everyone twice).
    const moved = await this.db.assessment.updateMany({
      where: { id, status: 'draft' },
      data: { status: 'published', publishedAt: new Date(), policyVersion: policy.version, latePolicy: (a.latePolicy ?? policy.data.late) as Prisma.InputJsonValue },
    });
    if (!moved.count) throw new ApiException('CONFLICT', 'This assessment is already published.', HttpStatus.CONFLICT);
    const students = await this.db.user.findMany({ where: { enrolments: { some: { status: 'active', sectionId: { in: a.sections.map((s) => s.sectionId) } } } }, select: { email: true, name: true } });
    const due = a.dueAt?.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    // Emails and notifications go out in the background, so publishing returns at once even for a large batch.
    const send = (st: { email: string; name: string }) => this.email.send(st.email, 'assessment.published', `New assessment: ${a.title}`, [
      `Hello ${(st.name || 'there').split(' ')[0]},`, `${u.name} has published “${a.title}” for ${a.course.code} ${a.course.name}.`, due ? `It is due on ${due} (IST).` : 'Your faculty will share the due date.',
      a.mode === 'team' ? 'This is team work: form or join a team before the team lock date.' : 'This is individual work.',
    ], { label: 'Open the brief', url: `${env.WEB_ORIGIN}/student/assessments/${id}` }).catch((e: Error) => this.log.warn(`publish ${id}: email to ${st.email} failed: ${e.message}`));
    void (async () => { for (let i = 0; i < students.length; i += 10) await Promise.all(students.slice(i, i + 10).map(send)); })();
    return { ...(await this.view(await this.svc.own(u, id))), notified: students.length, emailFailed: 0, warnings: issues };
  }

  @Post('assessments/:id/clone')
  @Can('assessment.manage')
  async clone(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.svc.own(u, id);
    const copy = await this.db.assessment.create({
      data: {
        courseId: a.courseId, title: `${a.title} (copy)`, kind: a.kind, mode: a.mode, teamMin: a.teamMin, teamMax: a.teamMax, brief: a.brief, weightPct: a.weightPct,
        viva: a.viva ?? DEFAULT_VIVA, latePolicy: a.status === 'draft' ? (a.latePolicy ?? undefined) : undefined, createdBy: u.id, clonedFrom: a.id,
        sections: { create: a.sections.map((s) => ({ sectionId: s.sectionId })) },
        crossSectionTeams: a.crossSectionTeams,
        deliverables: { create: a.deliverables.map((d) => ({ position: d.position, kind: d.kind, label: d.label, help: d.help, required: d.required, config: d.config ?? {} })) },
        criteria: { create: a.criteria.map((c) => ({ position: c.position, name: c.name, description: c.description, marks: c.marks, courseOutcomeId: c.courseOutcomeId, levels: c.levels ?? undefined, guide: c.guide ?? undefined })) },
        understanding: a.understanding ?? undefined, similarityThreshold: a.similarityThreshold, similarityPenaltyPct: a.similarityPenaltyPct,
      },
    });
    return { id: copy.id };
  }

  @Delete('assessments/:id')
  @Can('assessment.manage')
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.svc.own(u, id);
    if (a.status !== 'draft') throw new ApiException('CONFLICT', 'Only drafts can be deleted.', HttpStatus.CONFLICT);
    await this.db.assessment.delete({ where: { id } });
    return { ok: true };
  }
}
