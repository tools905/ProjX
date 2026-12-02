import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, ParseUUIDPipe, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IMPORT_FIELDS, MAX_IMPORT_BYTES, type ImportKindKey } from '@projx/shared';
import { z } from 'zod';
import { Can, CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { ScopeService } from '../common/scope.service';
import { parse } from '../common/zod';
import { QueueService } from '../queue/queue.service';
import { ImportsService } from './imports.service';

const uploadMeta = z.object({ kind: z.enum(['students', 'staff']), batch: z.string().optional() });

@Controller('v1/programme/imports')
export class ImportsController {
  constructor(@Inject(DB) private db: Db, @Inject(ScopeService) private scope: ScopeService,
    @Inject(ImportsService) private imports: ImportsService, @Inject(QueueService) private q: QueueService) {}

  @Get()
  @Can('roster.manage')
  async history(@CurrentUser() u: AuthUser) {
    const p = await this.scope.adminProgramme(u);
    const rows = await this.db.import.findMany({ where: { programmeId: p.id, status: { not: 'uploaded' } }, orderBy: { createdAt: 'desc' }, take: 20 });
    const by = new Map((await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.createdBy!).filter(Boolean) } } })).map((x) => [x.id, x.name]));
    return { items: rows.map((r) => ({ id: r.id, kind: r.kind, fileName: r.fileName, status: r.status, totals: r.totals, createdAt: r.createdAt, by: by.get(r.createdBy ?? '') ?? '' })) };
  }

  /** Step 1: upload. Returns headers, a preview and a suggested column map. */
  @Post()
  @Can('roster.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES } }))
  async upload(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: unknown) {
    if (!file) throw new ApiException('VALIDATION', 'Choose a file to upload.', HttpStatus.BAD_REQUEST);
    const meta = parse(uploadMeta, body);
    const p = await this.scope.adminProgramme(u);
    let sectionId: string | null = null;
    if (meta.kind === 'students' && meta.batch) {
      const term = await this.scope.activeTerm(p.id);
      const sec = term && await this.db.section.findFirst({ where: { course: { termId: term.id }, OR: [{ batch: meta.batch }, { name: meta.batch }] } });
      if (!sec) throw new ApiException('VALIDATION', `Section ${meta.batch} does not exist this term.`, HttpStatus.BAD_REQUEST);
      sectionId = sec.id;
    }
    const { headers, rows } = this.imports.parseFile(file.originalname, file.buffer);
    const imp = await this.db.import.create({ data: { programmeId: p.id, kind: meta.kind, fileName: file.originalname, sectionId, createdBy: u.id, totals: { rows: rows.length },
      columnMap: this.imports.guessMap(meta.kind, headers), rows: { create: rows.map((data, i) => ({ rowNo: i + 2, data })) } } });
    return { id: imp.id, headers, preview: rows.slice(0, 5), columnMap: imp.columnMap, fields: IMPORT_FIELDS[meta.kind], rows: rows.length };
  }

  /** Step 2: confirm the column map and start checking rows. */
  @Put(':id/columns')
  @Can('roster.manage')
  @HttpCode(202)
  async columns(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const imp = await this.own(u, id);
    const fields = IMPORT_FIELDS[imp.kind as ImportKindKey];
    const { columnMap } = parse(z.object({ columnMap: z.record(z.string().nullable()) }), body);
    const missing = fields.filter((f) => f.required && !columnMap[f.key]);
    if (missing.length) throw new ApiException('VALIDATION', `Match a column for: ${missing.map((m) => m.label).join(', ')}.`, HttpStatus.BAD_REQUEST);
    await this.db.import.update({ where: { id }, data: { columnMap, status: 'validating' } });
    return { jobId: await this.q.send('import.validate', { importId: id, ownerId: u.id }), queue: 'import.validate' };
  }

  /** Step 3: the checked rows. */
  @Get(':id')
  @Can('roster.manage')
  async get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const imp = await this.own(u, id);
    const rows = await this.db.importRow.findMany({ where: { importId: id }, orderBy: { rowNo: 'asc' } });
    return {
      id: imp.id, kind: imp.kind, fileName: imp.fileName, status: imp.status, totals: imp.totals, sendInvites: imp.sendInvites, columnMap: imp.columnMap,
      fields: IMPORT_FIELDS[imp.kind as ImportKindKey],
      invalid: rows.filter((r) => (r.errors as unknown[]).length && !r.skipped).map((r) => ({ id: r.id, rowNo: r.rowNo, values: this.imports.fields(imp, r), errors: r.errors })),
      skipped: rows.filter((r) => r.skipped).length,
    };
  }

  /** Fix a bad row in place, then re-check the whole file (duplicates depend on other rows). */
  @Patch(':id/rows/:rowId')
  @Can('roster.manage')
  @HttpCode(202)
  async fixRow(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('rowId', ParseUUIDPipe) rowId: string, @Body() body: unknown) {
    const imp = await this.own(u, id);
    const values = parse(z.record(z.string()), body);
    const row = await this.db.importRow.findFirst({ where: { id: rowId, importId: id } });
    if (!row) throw new ApiException('NOT_FOUND', 'Row not found.', HttpStatus.NOT_FOUND);
    const map = imp.columnMap as Record<string, string | null>;
    const data = { ...(row.data as Record<string, string>) };
    for (const [k, v] of Object.entries(values)) if (map[k]) data[map[k]!] = v.trim();
    await this.db.importRow.update({ where: { id: rowId }, data: { data } });
    return { jobId: await this.q.send('import.validate', { importId: id, ownerId: u.id }), queue: 'import.validate' };
  }

  @Post(':id/rows/:rowId/skip')
  @Can('roster.manage')
  async skipRow(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('rowId', ParseUUIDPipe) rowId: string) {
    await this.own(u, id);
    await this.db.importRow.updateMany({ where: { id: rowId, importId: id }, data: { skipped: true } });
    return { ok: true };
  }

  /** Step 4: import. The admin chooses here whether to create accounts and send invites. */
  @Post(':id/commit')
  @Can('roster.manage')
  @HttpCode(202)
  async commit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { sendInvites } = parse(z.object({ sendInvites: z.boolean() }), body);
    const imp = await this.own(u, id);
    if (imp.status !== 'validated') throw new ApiException('CONFLICT', 'Check the rows before importing.', HttpStatus.CONFLICT);
    const open = await this.db.importRow.count({ where: { importId: id, skipped: false, NOT: { errors: { equals: [] } } } });
    if (open) throw new ApiException('CONFLICT', `${open} rows still have problems. Fix or skip them first.`, HttpStatus.CONFLICT);
    await this.db.import.update({ where: { id }, data: { sendInvites, status: 'committing' } });
    return { jobId: await this.q.send('import.commit', { importId: id, adminName: u.name, ownerId: u.id }), queue: 'import.commit' };
  }

  @Post(':id/undo')
  @Can('roster.manage')
  @HttpCode(202)
  async undo(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const imp = await this.own(u, id);
    if (imp.status !== 'committed') throw new ApiException('CONFLICT', 'Only a finished import can be undone.', HttpStatus.CONFLICT);
    return { jobId: await this.q.send('import.undo', { importId: id, ownerId: u.id }), queue: 'import.undo' };
  }

  private async own(u: AuthUser, id: string) {
    const p = await this.scope.adminProgramme(u);
    const imp = await this.db.import.findFirst({ where: { id, programmeId: p.id } });
    if (!imp) throw new ApiException('NOT_FOUND', 'Import not found.', HttpStatus.NOT_FOUND);
    return imp;
  }
}
