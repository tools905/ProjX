import { Body, Controller, Delete, Get, HttpStatus, Inject, Logger, Param, ParseUUIDPipe, Post, Put, UploadedFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { AnyFilesInterceptor, FileInterceptor } from '@nestjs/platform-express';
import type { Prisma } from '@prisma/client';
import { autoOutcomes, DEFAULT_DELIVERABLES, FILE_TYPES, judgingPutSchema, type FileType } from '@projx/shared';
import { createHash } from 'node:crypto';
import { AiService, type Schema } from '../ai/ai.service';
import { fileText } from '../ai/extract';
import { AssessmentsService } from '../assessments/assessments.service';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { parse } from '../common/zod';
import * as XLSX from 'xlsx';
import { parseTemplate, rubricFromSheet, type Prefill } from './template';
import type { Guide, Understanding } from './truth.service';

const PREFILL_SCHEMA: Schema = {
  type: 'object', properties: {
    title: { type: 'string', nullable: true }, mode: { type: 'string', nullable: true, description: '"individual" or "team"' },
    teamMin: { type: 'integer', nullable: true }, teamMax: { type: 'integer', nullable: true },
    opensAt: { type: 'string', nullable: true, description: 'ISO date-time, IST if no zone' }, dueAt: { type: 'string', nullable: true }, teamLockAt: { type: 'string', nullable: true },
    weightPct: { type: 'integer', nullable: true }, brief: { type: 'string', nullable: true, description: 'What students must do, in the document’s words' },
    deliverables: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', description: 'file | repo | url | text' }, label: { type: 'string' }, required: { type: 'boolean' } } } },
    criteria: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, marks: { type: 'number' }, description: { type: 'string' },
      excellent: { type: 'string', nullable: true }, weak: { type: 'string', nullable: true }, mustHave: { type: 'string', nullable: true } } } },
    summary: { type: 'string', nullable: true, description: 'What the project is about, 2-4 sentences' }, goals: { type: 'string', nullable: true },
  },
};
const SUGGEST_SCHEMA: Schema = {
  type: 'object', properties: {
    summary: { type: 'string', nullable: true }, goals: { type: 'string', nullable: true }, mustHave: { type: 'string', nullable: true },
    criteria: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, excellent: { type: 'string', nullable: true }, weak: { type: 'string', nullable: true }, mustHave: { type: 'string', nullable: true } } } },
  },
};

type BriefSuggest = { summary?: string | null; goals?: string | null; mustHave?: string | null; criteria?: { name: string; excellent?: string; weak?: string; mustHave?: string }[] };

const MAX_GUIDELINES = 30_000;
const PREFILL_BUDGET_MS = 30_000;
type Doc = 'guidelines' | 'syllabus';
/** The uploaded documents survive saves of the other understanding fields. */
const keepGuidelines = (u: unknown) => { const x = (u ?? {}) as Understanding; return {
  ...(x.guidelines ? { guidelines: x.guidelines, guidelinesFile: x.guidelinesFile } : {}), ...(x.syllabus ? { syllabus: x.syllabus, syllabusFile: x.syllabusFile } : {}) }; };

/** Pilot assessment setup: create-from-document, the documents the AI marks against (guidelines, syllabus), and suggestions. */
@Controller('v1/assessments/:id')
export class SetupController {
  private briefCache = new Map<string, BriefSuggest>();
  private log = new Logger(SetupController.name);
  constructor(@Inject(DB) private db: Db, @Inject(AssessmentsService) private svc: AssessmentsService, @Inject(AiService) private ai: AiService) {}

  /** Saves the interview. Locked after publish: from then on only grievance rulings add to the source of truth. */
  @Put('judging')
  @Can('assessment.manage')
  async judging(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const v = parse(judgingPutSchema, body);
    const a = await this.svc.own(u, id);
    if (a.status !== 'draft') throw new ApiException('CONFLICT', 'Students can already see this assessment, so how it is judged is locked. Grievance rulings add clarifications.', HttpStatus.CONFLICT);
    const ids = new Set(a.criteria.map((c) => c.id));
    await this.db.$transaction([
      this.db.assessment.update({ where: { id }, data: { understanding: { ...v.understanding, ...keepGuidelines(a.understanding) }, similarityThreshold: v.similarityThreshold, similarityPenaltyPct: v.similarityPenaltyPct } }),
      ...v.guides.filter((g) => ids.has(g.criterionId)).map((g) => this.db.rubricCriterion.update({ where: { id: g.criterionId }, data: { guide: g.guide } })),
    ]);
    return { ok: true, issues: await this.svc.issues(await this.svc.own(u, id)) };
  }

  /**
   * One click from a document: our template is read exactly; any other brief is read by the AI (when a key is set).
   * Fills the draft and says which fields to check. Only drafts.
   */
  @Post('prefill')
  @Can('assessment.manage')
  @UseInterceptors(AnyFilesInterceptor({ limits: { fileSize: 20 * 1024 * 1024, files: 6 } }))
  async prefill(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFiles() files: Express.Multer.File[] | undefined) {
    // One or more documents (e.g. a brief PDF and a rubric spreadsheet): read together as one source.
    if (!files?.length) throw new ApiException('VALIDATION', 'Choose a .docx, .pdf or .xlsx file.', HttpStatus.BAD_REQUEST);
    const a = await this.svc.own(u, id);
    if (a.status !== 'draft') throw new ApiException('CONFLICT', 'Only drafts can be filled from a document.', HttpStatus.CONFLICT);
    const parts = await Promise.all(files.map(async (f) => ({ name: f.originalname, text: await fileText(f.originalname, f.buffer) })));
    const unread = parts.filter((x) => x.text.trim().length < 30).map((x) => x.name);
    const read = parts.filter((x) => x.text.trim().length >= 30);
    if (!read.length) throw new ApiException('VALIDATION', 'We couldn’t read any text in those files. Use .docx, .xlsx or a text-based .pdf.', HttpStatus.BAD_REQUEST);
    const text = read.length === 1 ? read[0]!.text : read.map((x) => `=== ${x.name} ===\n${x.text}`).join('\n\n');
    let p = parseTemplate(text);
    let via: 'template' | 'ai' | 'text' = 'template';
    let aiError: string | null = null;
    if (!p && !this.ai.offline) {
      type Raw = Omit<Prefill, 'criteria' | 'deliverables' | 'mode'> & { mode?: string | null; summary?: string | null; goals?: string | null;
        deliverables?: { kind?: string; label?: string; required?: boolean }[] | null;
        criteria?: { name?: string; marks?: number; description?: string; excellent?: string | null; weak?: string | null; mustHave?: string | null }[] | null };
      try {
        // A faculty member is watching a spinner: give the AI at most PREFILL_BUDGET_MS, then fall back to the text.
        this.ai.lastError.delete('prefill');
        const r = await Promise.race([
          this.ai.json<Raw>('prefill', 'a',
            'You read a faculty member’s assessment documents (a brief, and sometimes a rubric or marking-scheme spreadsheet) and fill a form. Rubric criteria and their marks often come from the spreadsheet: copy each parameter with its marks. Copy only what the documents say; leave a field null when it is not in the document. Never invent dates, marks or criteria.',
            `DOCUMENT\n${text.slice(0, 60_000)}`, PREFILL_SCHEMA),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`The AI took too long to read the document.${this.ai.lastError.get('prefill') ? ` Last error: ${this.ai.lastError.get('prefill')}` : ''}`)), PREFILL_BUDGET_MS)),
        ]);
        // The model's JSON is not trusted: anything malformed is dropped, so a bad field never breaks the save.
        const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
        const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
        const mode = str(r.mode)?.toLowerCase();
        const kinds = ['file', 'repo', 'url', 'text'] as const;
        p = {
          title: str(r.title), brief: str(r.brief), opensAt: str(r.opensAt), dueAt: str(r.dueAt), teamLockAt: str(r.teamLockAt),
          mode: mode === 'team' || mode === 'individual' ? mode : undefined, teamMin: num(r.teamMin), teamMax: num(r.teamMax), weightPct: num(r.weightPct),
          deliverables: (r.deliverables ?? []).flatMap((d) => {
            const kind = kinds.find((k) => k === str(d?.kind)?.toLowerCase()); const label = str(d?.label);
            return kind && label ? [{ kind, label, required: d.required !== false }] : [];
          }),
          criteria: (r.criteria ?? []).flatMap((c) => {
            const name = str(c?.name); const marks = num(c?.marks);
            if (!name || !marks || marks <= 0) return []; // no marks in the document means no rubric to copy
            if (/^(grand\s+)?total\b/i.test(name)) return []; // a sheet's total row is not a criterion
            return [{ name, marks, description: str(c.description) ?? '', guide: Object.fromEntries(Object.entries({ excellent: str(c.excellent), weak: str(c.weak), mustHave: str(c.mustHave) }).filter(([, x]) => x)) as Record<string, string> }];
          }),
          understanding: Object.fromEntries(Object.entries({ summary: str(r.summary), goals: str(r.goals) }).filter(([, x]) => x)) as Record<string, string>,
        };
        via = 'ai';
      } catch (e) {
        aiError = (e as Error).message.slice(0, 300);
        this.log.warn(`prefill AI failed, using the text instead: ${aiError}`);
      }
    }
    // Documents only (no labelled template, no AI): the brief text goes into the brief.
    if (!p) { via = 'text'; p = { brief: read.filter((x) => !/\.(xlsx|xls|csv)$/i.test(x.name)).map((x) => x.text).join('\n\n').slice(0, 5000) || text.slice(0, 5000) }; }
    // A rubric spreadsheet is read exactly (no AI needed): its criteria and marks become the rubric.
    if (!p.criteria?.length) {
      for (const f of files.filter((x) => /\.(xlsx|xls)$/i.test(x.originalname))) {
        try {
          const wb = XLSX.read(f.buffer, { type: 'buffer' });
          const sheets = [...wb.SheetNames].sort((x, y) => Number(/mark|rubric|scheme|criteri/i.test(y)) - Number(/mark|rubric|scheme|criteri/i.test(x)));
          for (const n of sheets) { const c = rubricFromSheet(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, { header: 1, blankrows: false })); if (c.length) { p.criteria = c; break; } }
        } catch { /* not a readable sheet */ }
        if (p.criteria?.length) break;
      }
    }
    const out = await this.apply(a.id, p);
    // The guidelines the AI marks against: the documents (PDF/Word), not the rubric spreadsheet, when both were given.
    const docs = read.filter((x) => !/\.(xlsx|xls|csv)$/i.test(x.name));
    const guide = docs.length ? docs : read;
    await this.saveDoc(a.id, 'guidelines', guide.map((x) => x.name).join(', '), guide.length === 1 ? guide[0]!.text : guide.map((x) => `=== ${x.name} ===\n${x.text}`).join('\n\n'));
    return { ...out, filled: [...out.filled, 'Guidelines for the AI'], via, aiError, unread };
  }

  /**
   * The documents the AI marks against (4 Dec 2026): the project guidelines and the course syllabus (PDF, Word or
   * Excel). Their full text joins the source of truth with the rubric, so the AI reads them for every project and
   * criterion. Drafts only: after publish the standard is locked.
   */
  @Post('guidelines')
  @Can('assessment.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  guidelines(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) { return this.document(u, id, 'guidelines', file); }

  @Post('syllabus')
  @Can('assessment.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  syllabus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) { return this.document(u, id, 'syllabus', file); }

  @Delete('guidelines')
  @Can('assessment.manage')
  dropGuidelines(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.dropDocument(u, id, 'guidelines'); }

  @Delete('syllabus')
  @Can('assessment.manage')
  dropSyllabus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.dropDocument(u, id, 'syllabus'); }

  private async document(u: AuthUser, id: string, doc: Doc, file: Express.Multer.File | undefined) {
    if (!file) throw new ApiException('VALIDATION', 'Choose a .pdf, .docx or .xlsx file.', HttpStatus.BAD_REQUEST);
    const a = await this.svc.own(u, id);
    if (a.status !== 'draft') throw new ApiException('CONFLICT', 'Students can already see this assessment, so what it is judged against is locked.', HttpStatus.CONFLICT);
    const text = await fileText(file.originalname, file.buffer);
    if (text.trim().length < 30) throw new ApiException('VALIDATION', 'We couldn’t read any text in that file. Use a .docx, .xlsx or a text-based .pdf.', HttpStatus.BAD_REQUEST);
    return this.saveDoc(id, doc, file.originalname, text);
  }

  private async dropDocument(u: AuthUser, id: string, doc: Doc) {
    const a = await this.svc.own(u, id);
    if (a.status !== 'draft') throw new ApiException('CONFLICT', 'Students can already see this assessment, so what it is judged against is locked.', HttpStatus.CONFLICT);
    const { [doc]: _t, [`${doc}File` as const]: _f, ...rest } = (a.understanding ?? {}) as Understanding;
    await this.db.assessment.update({ where: { id }, data: { understanding: rest as Prisma.InputJsonValue } });
    return { ok: true };
  }

  private async saveDoc(id: string, doc: Doc, name: string, text: string) {
    const cur = (await this.db.assessment.findUniqueOrThrow({ where: { id }, select: { understanding: true } })).understanding as Understanding | null;
    // Postgres JSON cannot hold NUL characters, which some PDFs produce.
    const clean = text.replace(/\u0000/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_GUIDELINES);
    await this.db.assessment.update({ where: { id }, data: { understanding: { ...(cur ?? {}), [doc]: clean, [`${doc}File`]: name.slice(0, 120) } } });
    return { file: name, chars: clean.length, preview: clean.slice(0, 600) };
  }

  private async apply(id: string, p: Prefill) {
    const filled: string[] = [];
    const data: Prisma.AssessmentUpdateInput = {};
    const set = <K extends keyof Prisma.AssessmentUpdateInput>(k: K, v: Prisma.AssessmentUpdateInput[K] | undefined | null, label: string) => { if (v != null && v !== '') { data[k] = v; filled.push(label); } };
    set('title', p.title?.slice(0, 120), 'Title');
    if (p.mode) { set('mode', p.mode, 'Who submits'); if (p.mode === 'team') { const size = Math.min(8, Math.max(1, Math.round(p.teamMax ?? p.teamMin ?? 4))); data.teamMin = size; data.teamMax = size; filled.push('Team size'); } }
    for (const [k, l] of [['opensAt', 'Opens'], ['dueAt', 'Due'], ['teamLockAt', 'Team lock date']] as const) { const d = p[k] ? new Date(p[k]!) : null; if (d && !isNaN(d.getTime()) && d.getTime() > Date.now()) set(k, d, l); /* a date already past (an old brief) is not copied */ }
    set('weightPct', p.weightPct && p.weightPct >= 1 && p.weightPct <= 100 ? Math.round(p.weightPct) : null, 'Weight');
    set('latePolicy', p.latePolicy, 'Late policy');
    set('brief', p.brief?.slice(0, 5000), 'Brief');
    set('similarityThreshold', p.similarityThreshold, 'Similarity threshold');
    set('similarityPenaltyPct', p.similarityPenaltyPct, 'Similarity penalty');
    // Clipped to what the "How you'll judge it" step accepts (packages/shared pilot.ts), so later saves never fail on length.
    const fit = (o: Record<string, string>, max: (k: string) => number) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.slice(0, max(k))]));
    if (p.understanding && Object.keys(p.understanding).length) set('understanding', { ...fit(p.understanding, (k) => (k === 'summary' || k === 'notes' ? 3000 : 1500)), ...keepGuidelines((await this.db.assessment.findUniqueOrThrow({ where: { id }, select: { understanding: true } })).understanding) }, 'Project understanding');
    p.criteria?.forEach((c) => { c.guide = fit(c.guide ?? {}, () => 1500); });
    await this.db.assessment.update({ where: { id }, data });
    if (p.deliverables?.length) {
      const types = (x?: string[]) => { const t = (x ?? []).map((s) => s.toLowerCase().replace(/^\./, '')).map((s) => (s === 'doc' ? 'docx' : s === 'ppt' ? 'pptx' : s)).filter((s): s is FileType => s in FILE_TYPES); return t.length ? t : ['pdf', 'docx', 'zip'] as FileType[]; };
      await this.db.$transaction([
        this.db.deliverableItem.deleteMany({ where: { assessmentId: id } }),
        this.db.deliverableItem.createMany({ data: p.deliverables.slice(0, 12).map((d, i) => ({ assessmentId: id, position: i, kind: d.kind, label: d.label.slice(0, 80), help: '', required: d.required,
          config: d.kind === 'file' ? { types: types(d.types), maxMb: 50, maxFiles: 5 } : d.kind === 'text' ? { long: true, maxWords: null } : {} })) }),
      ]);
      filled.push('What students submit');
    } else if (!(await this.db.deliverableItem.count({ where: { assessmentId: id } }))) {
      await this.db.deliverableItem.createMany({ data: DEFAULT_DELIVERABLES.map((d, i) => ({ assessmentId: id, position: i, kind: d.kind, label: d.label, help: d.help, required: d.required, config: d.config })) });
    }
    if (p.criteria?.length) {
      await this.db.$transaction([
        this.db.rubricCriterion.deleteMany({ where: { assessmentId: id } }),
        this.db.rubricCriterion.createMany({ data: autoOutcomes(p.criteria.slice(0, 12).map((c) => ({ ...c, courseOutcomeId: null as string | null })),
          await this.db.courseOutcome.findMany({ where: { course: { assessments: { some: { id } } }, status: 'approved' }, orderBy: { position: 'asc' } })).map((c, i) => ({ assessmentId: id, position: i, courseOutcomeId: c.courseOutcomeId, name: c.name.slice(0, 80), description: (c.description ?? '').slice(0, 240), marks: Math.max(0.5, Math.min(100, c.marks || 1)), guide: c.guide })) }),
      ]);
      filled.push('Rubric');
      if (p.criteria.some((c) => Object.keys(c.guide ?? {}).length)) filled.push('How each criterion is judged');
    }
    const all = ['Title', 'Who submits', 'Opens', 'Due', 'Weight', 'Late policy', 'Brief', 'What students submit', 'Rubric'];
    return { filled, check: all.filter((x) => !filled.includes(x)) };
  }

  /**
   * Suggestions for each input, from exactly two sources (Ananya, 2 Dec 2026):
   * (1) the AI's reading of this brief, (2) how this faculty member set up their past assessments.
   * A field with no suggestion is simply absent, and the UI shows nothing for it.
   */
  @Get('suggestions')
  @Can('assessment.manage')
  async suggestions(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const a = await this.svc.own(u, id);
    const out: Record<string, { value: unknown; source: string }> = {};
    const past = await this.db.assessment.findMany({
      where: { id: { not: id }, status: { in: ['published', 'closed'] }, course: { staff: { some: { userId: u.id } } } },
      include: { criteria: { orderBy: { position: 'asc' } }, deliverables: { where: { removedAt: null }, orderBy: { position: 'asc' } } }, orderBy: { publishedAt: 'desc' }, take: 10,
    });
    const last = past[0];
    if (last) {
      const from = `from “${last.title}”`;
      if (a.mode === 'team' && last.mode === 'team' && last.teamMax) out.teamSize = { value: last.teamMax, source: from };
      if (last.weightPct) out.weightPct = { value: last.weightPct, source: from };
      if (last.latePolicy) out.latePolicy = { value: last.latePolicy, source: from };
      out.similarity = { value: { threshold: last.similarityThreshold, penalty: last.similarityPenaltyPct }, source: from };
      if (!a.criteria.length && last.criteria.length) out.criteria = { value: last.criteria.map((c) => ({ name: c.name, marks: c.marks, description: c.description })), source: from };
      const lu = (last.understanding ?? {}) as Understanding;
      if (lu.ignore) out['understanding.ignore'] = { value: lu.ignore, source: from };
    }
    // Per criterion: how this faculty judged a criterion with the same name before, plus rulings from upheld grievances on it.
    for (const c of a.criteria) {
      const prev = past.find((p) => p.criteria.some((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase() && x.guide));
      const g = prev?.criteria.find((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase())?.guide as Guide | undefined;
      if (prev && g) for (const [k, v] of Object.entries(g)) if (v) out[`guide.${c.id}.${k}`] = { value: v, source: `from “${prev.title}”` };
      const rulings = await this.db.grievance.findMany({ where: { state: 'upheld', clarification: { not: null }, score: { name: { equals: c.name, mode: 'insensitive' } }, evaluation: { assessment: { course: { staff: { some: { userId: u.id } } } } } }, take: 3, orderBy: { ruledAt: 'desc' } });
      if (rulings.length) out[`guide.${c.id}.mistakes`] = { value: rulings.map((r) => r.clarification).join(' '), source: 'from your past grievance rulings' };
    }
    // From the brief (AI). Cached per brief text so it isn't asked again on every visit.
    if (!this.ai.offline && a.brief.trim().length >= 80) {
      const key = createHash('sha256').update(a.brief + a.criteria.map((c) => c.name).join('|')).digest('hex');
      let r = this.briefCache.get(key);
      if (!r) {
        r = await this.ai.json<BriefSuggest>('suggest', 'a', 'You help a faculty member describe how they will judge a project. Base every suggestion only on the brief and criteria given. Keep each suggestion under 60 words. Leave a field null if the brief says nothing about it.',
          `BRIEF\n${a.brief}\n\nCRITERIA\n${a.criteria.map((c) => `- ${c.name}: ${c.description}`).join('\n')}`, SUGGEST_SCHEMA, true).catch((): BriefSuggest => ({}));
        this.briefCache.set(key, r);
      }
      for (const k of ['summary', 'goals', 'mustHave'] as const) if (r[k]) out[`understanding.${k}`] ??= { value: r[k], source: 'from your brief' };
      for (const s of r.criteria ?? []) {
        const c = a.criteria.find((x) => x.name.trim().toLowerCase() === s.name?.trim().toLowerCase());
        if (c) for (const k of ['excellent', 'weak', 'mustHave'] as const) if (s[k]) out[`guide.${c.id}.${k}`] ??= { value: s[k], source: 'from your brief' };
      }
    }
    return { items: out };
  }
}
