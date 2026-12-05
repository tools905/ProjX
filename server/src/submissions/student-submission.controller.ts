import { Body, Controller, Delete, Get, HttpStatus, Inject, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { claimReviewSchema, MAX_FILE_MB, MAX_SUBMISSION_MB, partsPutSchema, type FileType } from '@projx/shared';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException, forbidden } from '../common/errors';
import { parse } from '../common/zod';
import { env } from '../env';
import { allowedExt, extOf, sniff, SubmissionService, type FullSubmission } from './submission.service';
import { first, WorkService, type StudentAssessment } from './work.service';

const MB = 1_000_000; // same unit as the Storage bucket limit

/** F-SUB-02..06: the student's (or team's) submission, receipt and claims. */
@Controller('v1/student/assessments/:id/submission')
export class StudentSubmissionController {
  constructor(@Inject(DB) private db: Db, @Inject(SubmissionService) private svc: SubmissionService, @Inject(WorkService) private work: WorkService,
    @Inject(EmailService) private email: EmailService) {}

  @Get()
  @Can('submission.create')
  async get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { a, s } = await this.svc.context(u, id);
    return this.svc.view(u, a, s);
  }

  private async editable(u: AuthUser, id: string) {
    const ctx = await this.svc.context(u, id);
    if (ctx.s.status !== 'draft') throw new ApiException('CONFLICT', 'This is already submitted. Choose “Replace submission” to change it.', HttpStatus.CONFLICT);
    if (this.svc.window(ctx.a).state === 'closed') throw new ApiException('CONFLICT', 'Submissions are closed for this assessment.', HttpStatus.CONFLICT);
    return ctx;
  }

  private item(a: StudentAssessment, itemId: string, kind?: string) {
    const it = a.deliverables.find((d) => d.id === itemId && (!kind || d.kind === kind));
    if (!it) throw new ApiException('NOT_FOUND', 'This item is not part of the assessment any more. Refresh the page.', HttpStatus.NOT_FOUND);
    return it;
  }

  private async out(u: AuthUser, a: StudentAssessment, sid: string) { return this.svc.view(u, a, await this.svc.reload(sid)); }

  /** Clears declarations: anyone's edit means everyone confirms again. */
  /**
   * Files or answers changed: everyone confirms the new version again. Teammates whose tick was cleared are emailed,
   * so the last person to finish doesn't have to chase them. (Editing parts does not clear ticks; claims are checked after submit.)
   */
  private async changed(s: FullSubmission, u: AuthUser, a: StudentAssessment) {
    const cleared = s.declarations.filter((d) => d.userId !== u.id).map((d) => d.userId);
    await this.db.declaration.deleteMany({ where: { submissionId: s.id } });
    if (!cleared.length) return;
    const people = await this.db.user.findMany({ where: { id: { in: cleared } } });
    for (const p of people) await this.email.send(p.email, 'submission.retick', `Please confirm again: ${a.title}`, [
      `Hello ${first(p.name)},`, `${u.name} changed your team’s submission, so your “own work” tick was cleared.`, 'Open the submission, check it, and tick again so your team can submit.',
    ], { label: 'Open the submission', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}/submit` });
  }

  /** Text and link answers. */
  @Put('answers/:itemId')
  @Can('submission.create')
  async answer(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown) {
    const { value } = parse(z.object({ value: z.string().max(40_000) }), body);
    const { a, s } = await this.editable(u, id);
    const it = this.item(a, itemId);
    if (it.kind === 'url' && value.trim() && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(value.trim())) throw new ApiException('VALIDATION', 'Enter a full link starting with https://', HttpStatus.BAD_REQUEST);
    if (it.kind !== 'url' && it.kind !== 'text') throw new ApiException('VALIDATION', 'Use the upload or repository box for this item.', HttpStatus.BAD_REQUEST);
    await this.db.submission.update({ where: { id: s.id }, data: { answers: JSON.parse(JSON.stringify({ ...(s.answers as object), [itemId]: value.trim() ? value : undefined })) } });
    await this.changed(s, u, a);
    return this.out(u, a, s.id);
  }

  /** Repository link: checked on GitHub now; the commit is pinned again at submit. */
  @Put('repo/:itemId')
  @Can('submission.create')
  async repo(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown) {
    const { url } = parse(z.object({ url: z.string().max(300) }), body);
    const { a, s } = await this.editable(u, id);
    this.item(a, itemId, 'repo');
    const value = url.trim() ? await this.svc.github(url) : undefined;
    await this.db.submission.update({ where: { id: s.id }, data: { answers: JSON.parse(JSON.stringify({ ...(s.answers as object), [itemId]: value })) } });
    await this.changed(s, u, a);
    return this.out(u, a, s.id);
  }

  /** Step 1 of an upload: checks type, size and count, then returns a one-time signed URL the browser uploads to directly. */
  @Post('files')
  @Can('submission.create')
  async sign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const f = parse(z.object({ itemId: z.string().uuid(), name: z.string().trim().min(1).max(200), size: z.number().int().min(1) }), body);
    const { a, s } = await this.editable(u, id);
    const it = this.item(a, f.itemId, 'file');
    const cfg = it.config as { types: FileType[]; maxMb: number; maxFiles: number };
    const exts = allowedExt(cfg.types);
    if (!exts.includes(extOf(f.name))) throw new ApiException('VALIDATION', `${f.name} is not allowed here. Use ${exts.slice(0, 6).map((e) => `.${e}`).join(', ')}${exts.length > 6 ? '…' : ''}.`, HttpStatus.BAD_REQUEST);
    const mine = s.files.filter((x) => x.itemId === it.id);
    if (mine.length >= cfg.maxFiles) throw new ApiException('VALIDATION', `You can add up to ${cfg.maxFiles} file${cfg.maxFiles > 1 ? 's' : ''} here. Remove one first.`, HttpStatus.BAD_REQUEST);
    // Each file up to 50 MB (Supabase free plan); a submission up to 200 MB across several files (5 Dec 2026).
    const perFile = Math.min(cfg.maxMb, MAX_FILE_MB);
    if (f.size > perFile * MB) throw new ApiException('VALIDATION', `${f.name} is ${(f.size / MB).toFixed(0)} MB. Each file can be up to ${perFile} MB: split it into several ZIPs (up to ${MAX_SUBMISSION_MB} MB in all), or leave out videos and link to them.`, HttpStatus.BAD_REQUEST);
    if (s.files.reduce((n, x) => n + x.size, 0) + f.size > MAX_SUBMISSION_MB * MB) throw new ApiException('VALIDATION', `A submission can total ${MAX_SUBMISSION_MB} MB.`, HttpStatus.BAD_REQUEST);
    const row = await this.db.submissionFile.create({ data: { submissionId: s.id, itemId: it.id, name: f.name, size: f.size, path: 'pending', uploadedBy: u.id } });
    const path = `work/${a.id}/${s.id}/${row.id}.${extOf(f.name)}`;
    const { data, error } = await this.work.storage.createSignedUploadUrl(path);
    if (error || !data) { await this.db.submissionFile.delete({ where: { id: row.id } }); throw new ApiException('INTERNAL', 'Could not start the upload. Try again.', HttpStatus.BAD_GATEWAY); }
    await this.db.submissionFile.update({ where: { id: row.id }, data: { path } });
    await this.changed(s, u, a);
    return { fileId: row.id, uploadUrl: data.signedUrl };
  }

  /** Step 2: after the upload, check the bytes match the type (the scan) and fingerprint them (SHA-256). */
  @Post('files/:fileId/confirm')
  @Can('submission.create')
  async confirm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    const { a, s } = await this.editable(u, id);
    const f = s.files.find((x) => x.id === fileId);
    if (!f) throw new ApiException('NOT_FOUND', 'File not found.', HttpStatus.NOT_FOUND);
    const { data } = await this.work.storage.download(f.path);
    const fail = async (msg: string) => {
      await this.work.storage.remove([f.path]);
      await this.db.submissionFile.delete({ where: { id: f.id } });
      throw new ApiException('VALIDATION', msg, HttpStatus.BAD_REQUEST);
    };
    if (!data) return fail(`${f.name} did not finish uploading. Try again.`);
    const buf = Buffer.from(await data.arrayBuffer());
    if (!sniff(extOf(f.name), buf.subarray(0, 8192))) return fail(`${f.name} doesn’t look like a real .${extOf(f.name)} file, so we removed it. Export it again and re-upload.`);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    await this.db.submissionFile.update({ where: { id: f.id }, data: { sha256, size: buf.length, mime: data.type || 'application/octet-stream' } });
    return this.out(u, a, s.id);
  }

  @Delete('files/:fileId')
  @Can('submission.create')
  async removeFile(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    const { a, s } = await this.editable(u, id);
    const f = s.files.find((x) => x.id === fileId);
    if (f) {
      const kept = s.versions.some((v) => (v.files as { path: string }[]).some((x) => x.path === f.path)); // submitted files stay in storage (BR-12)
      if (!kept) await this.work.storage.remove([f.path]);
      await this.db.submissionFile.delete({ where: { id: f.id } });
      await this.changed(s, u, a);
    }
    return this.out(u, a, s.id);
  }

  /** Team parts and who owns each (BR-10). Full replace. A changed owner clears that part's reviews. */
  @Put('parts')
  @Can('submission.create')
  async parts(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { parts } = parse(partsPutSchema, body);
    const { a, s, team } = await this.editable(u, id);
    if (!team) throw new ApiException('CONFLICT', 'Parts are for team work.', HttpStatus.CONFLICT);
    const memberIds = new Set(team.members.map((m) => m.userId));
    if (parts.some((p) => p.ownerId && !memberIds.has(p.ownerId))) throw new ApiException('VALIDATION', 'Only team members can own a part.', HttpStatus.BAD_REQUEST);
    const names = parts.map((p) => p.name.toLowerCase());
    if (new Set(names).size !== names.length) throw new ApiException('VALIDATION', 'Two parts have the same name.', HttpStatus.BAD_REQUEST);
    const current = new Map(s.parts.map((p) => [p.id, p]));
    const keep = new Set(parts.map((p) => p.id).filter(Boolean));
    await this.db.$transaction(async (tx) => {
      await tx.modulePart.deleteMany({ where: { submissionId: s.id, id: { notIn: [...keep] as string[] } } });
      for (const [i, p] of parts.entries()) {
        const before = p.id ? current.get(p.id) : undefined;
        if (p.id && !before) throw new ApiException('VALIDATION', 'Refresh the page: a part was changed by a teammate.', HttpStatus.CONFLICT);
        if (before) {
          if (before.ownerId !== p.ownerId) await tx.claimReview.deleteMany({ where: { partId: before.id } });
          await tx.modulePart.update({ where: { id: before.id }, data: { position: i, name: p.name, ownerId: p.ownerId } });
        } else await tx.modulePart.create({ data: { submissionId: s.id, position: i, name: p.name, ownerId: p.ownerId } });
      }
    });
    return this.out(u, a, s.id);
  }

  @Post('declare')
  @Can('submission.create')
  async declare(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { agree } = parse(z.object({ agree: z.boolean() }), body);
    const { a, s } = await this.editable(u, id);
    if (agree) await this.db.declaration.upsert({ where: { submissionId_userId: { submissionId: s.id, userId: u.id } }, create: { submissionId: s.id, userId: u.id }, update: { at: new Date() } });
    else await this.db.declaration.deleteMany({ where: { submissionId: s.id, userId: u.id } });
    return this.out(u, a, s.id);
  }

  @Post('submit')
  @Can('submission.create')
  async submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { a, s } = await this.svc.context(u, id);
    const code = await this.svc.submit(u, a, s);
    return { ...(await this.out(u, a, s.id)), submitted: code };
  }

  /** Opens a new working copy. The last receipt stays the active one until the next submit (BR-12). */
  @Post('replace')
  @Can('submission.create')
  async replace(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { a, s } = await this.svc.context(u, id);
    if (s.status !== 'submitted') return this.out(u, a, s.id);
    // Students may replace their submission once, before the deadline (pilot rule). A new required item from faculty allows an update.
    const why = this.svc.cannotReplace(a, s);
    if (why) throw new ApiException('CONFLICT', why, HttpStatus.CONFLICT);
    await this.db.submission.update({ where: { id: s.id }, data: { status: 'draft' } });
    return this.out(u, a, s.id);
  }

  /** Confirm or dispute a teammate's claim until due + 48 h (BR-11). A dispute emails the claimant, the team and faculty. */
  @Post('parts/:partId/review')
  @Can('submission.create')
  async review(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('partId', ParseUUIDPipe) partId: string, @Body() body: unknown) {
    const v = parse(claimReviewSchema, body);
    const { a, s, team } = await this.svc.context(u, id);
    const part = s.parts.find((p) => p.id === partId);
    if (!team || !part) throw new ApiException('NOT_FOUND', 'Part not found.', HttpStatus.NOT_FOUND);
    if (!s.versions.length) throw new ApiException('CONFLICT', 'You can confirm claims once your team has submitted.', HttpStatus.CONFLICT);
    if (part.ownerId === u.id) throw forbidden('You can’t review your own claim.');
    if (!part.ownerId) throw new ApiException('CONFLICT', 'This part has no owner yet.', HttpStatus.CONFLICT);
    if (new Date() > this.svc.claimWindowEnd(a)) throw new ApiException('CONFLICT', 'The time to confirm or dispute claims has ended.', HttpStatus.CONFLICT);
    const prev = part.reviews.find((r) => r.reviewerId === u.id);
    if (prev?.resolvedAt) throw new ApiException('CONFLICT', 'Faculty already settled this.', HttpStatus.CONFLICT);
    const reason = v.verdict === 'dispute' ? v.reason : null;
    await this.db.claimReview.upsert({ where: { partId_reviewerId: { partId, reviewerId: u.id } }, create: { partId, reviewerId: u.id, verdict: v.verdict, reason }, update: { verdict: v.verdict, reason } });
    if (v.verdict === 'dispute' && prev?.verdict !== 'dispute') {
      const owner = part.owner!;
      const msg = [`${u.name} disputed ${owner.name}’s claim to “${part.name}” in ${team.name} (${a.title}).`, `Reason: ${reason}`];
      for (const m of team.members.filter((x) => x.userId !== u.id)) {
        await this.email.send(m.user.email, 'claim.disputed', `Claim disputed: “${part.name}”`, [`Hello ${first(m.user.name)},`, ...msg, 'Your faculty will decide. Nothing else is needed from you now.'],
          { label: 'See the claim', url: `${env.WEB_ORIGIN}/student/assessments/${a.id}/submit` });
      }
      for (const f of this.work.staffEmails(a)) {
        await this.email.send(f.email, 'claim.disputed', `Claim disputed in ${team.name}: “${part.name}”`, [`Hello ${first(f.name)},`, ...msg, 'Please keep the claim or give the part to someone else.'],
          { label: 'Decide', url: `${env.WEB_ORIGIN}/faculty/assessments/${a.id}/students?tab=teams` });
      }
    }
    return this.out(u, a, s.id);
  }
}
