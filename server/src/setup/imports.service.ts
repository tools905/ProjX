import { HttpStatus, Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { Import, ImportRow } from '@prisma/client';
import { IMPORT_FIELDS, MAX_IMPORT_ROWS, type ImportKindKey } from '@projx/shared';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { AccountsService } from '../common/accounts.service';
import { DB, type Db } from '../common/db';
import { EmailService } from '../common/email.service';
import { ApiException } from '../common/errors';
import { env } from '../env';
import { QueueService } from '../queue/queue.service';

export interface RowError { field: string; message: string }
type Row = Record<string, string>;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const GUESS: Record<string, string[]> = {
  name: ['name', 'fullname', 'studentname', 'facultyname'],
  email: ['email', 'emailid', 'emailaddress', 'mail', 'universityemail'],
  rollNo: ['rollno', 'rollnumber', 'roll', 'regno', 'registrationnumber', 'studentid'],
  section: ['section', 'sec', 'batch', 'class'],
  role: ['role', 'type'],
};

/** Import wizard (F-PROG-03, F-PROG-09): upload → match columns → check rows → import, with undo (BR-49). */
@Injectable()
export class ImportsService implements OnModuleInit {
  constructor(@Inject(DB) private db: Db, @Inject(QueueService) private q: QueueService,
    @Inject(AccountsService) private accounts: AccountsService, @Inject(EmailService) private email: EmailService) {}

  async onModuleInit() {
    await this.q.register<{ importId: string }>('import.validate', ({ importId }) => this.validate(importId));
    await this.q.register<{ importId: string; adminName: string }>('import.commit', (d) => this.commit(d.importId, d.adminName));
    await this.q.register<{ importId: string }>('import.undo', ({ importId }) => this.undo(importId));
  }

  /** Reads .csv or .xlsx into header + rows. */
  parseFile(name: string, buf: Buffer): { headers: string[]; rows: Row[] } {
    let table: string[][];
    if (/\.xlsx$/i.test(name)) {
      const wb = XLSX.read(buf, { type: 'buffer' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      table = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '' });
    } else if (/\.csv$/i.test(name)) {
      table = Papa.parse<string[]>(buf.toString('utf8').replace(/^﻿/, ''), { skipEmptyLines: true }).data;
    } else {
      throw new ApiException('VALIDATION', 'Upload a .csv or .xlsx file.', HttpStatus.BAD_REQUEST);
    }
    const [head, ...body] = table.filter((r) => r.some((c) => String(c).trim()));
    if (!head) throw new ApiException('VALIDATION', 'The file is empty.', HttpStatus.BAD_REQUEST);
    if (body.length > MAX_IMPORT_ROWS) throw new ApiException('VALIDATION', `Files can have at most ${MAX_IMPORT_ROWS} rows.`, HttpStatus.BAD_REQUEST);
    const headers = head.map((h, i) => String(h).trim() || `Column ${i + 1}`);
    return { headers, rows: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? '').trim()]))) };
  }

  guessMap(kind: ImportKindKey, headers: string[]) {
    const map: Record<string, string | null> = {};
    for (const f of IMPORT_FIELDS[kind]) map[f.key] = headers.find((h) => GUESS[f.key]?.includes(norm(h))) ?? null;
    return map;
  }

  /** Maps raw row → field values using the column map. */
  fields(imp: Import, row: ImportRow): Row {
    const map = (imp.columnMap ?? {}) as Record<string, string | null>;
    const raw = row.data as Row;
    const out: Row = {};
    for (const [k, col] of Object.entries(map)) out[k] = col ? (raw[col] ?? '').trim() : '';
    return out;
  }

  async validate(importId: string) {
    const imp = await this.db.import.update({ where: { id: importId }, data: { status: 'validating' }, include: { programme: { include: { institution: true } }, rows: { orderBy: { rowNo: 'asc' } } } });
    const domains = imp.programme.institution.domainAllowlist;
    const kind = imp.kind as ImportKindKey;
    const term = await this.db.term.findFirst({ where: { programmeId: imp.programmeId, status: 'active' } });
    const sectionNames = new Set((term ? await this.db.section.findMany({ where: { course: { termId: term.id } } }) : []).flatMap((s) => [s.name, s.batch ?? s.name]));
    const takenRolls = new Map((await this.db.user.findMany({ where: { rollNo: { not: null }, memberships: { some: { scopeId: imp.programmeId, role: 'student' } } }, select: { rollNo: true, email: true, name: true } }))
      .map((u) => [u.rollNo!.toUpperCase(), u]));
    const seenEmail = new Map<string, number>(), seenRoll = new Map<string, number>();
    let bad = 0;
    const updates: Promise<unknown>[] = [];
    for (const row of imp.rows) {
      const f = this.fields(imp, row);
      const errors: RowError[] = [];
      for (const fd of IMPORT_FIELDS[kind]) if (fd.required && !f[fd.key]) errors.push({ field: fd.key, message: `${fd.label} is missing` });
      if (f.email) {
        const email = f.email.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push({ field: 'email', message: 'Email is not valid' });
        else if (!domains.includes(email.split('@')[1])) errors.push({ field: 'email', message: 'Email is not a university address' });
        if (seenEmail.has(email)) errors.push({ field: 'email', message: `Same email as row ${seenEmail.get(email)}` });
        seenEmail.set(email, row.rowNo);
      }
      if (kind === 'students') {
        if (f.rollNo) {
          const roll = f.rollNo.toUpperCase();
          const owner = takenRolls.get(roll);
          if (owner && owner.email !== (f.email ?? '').toLowerCase()) errors.push({ field: 'rollNo', message: `Roll number already used by ${owner.name}` });
          if (seenRoll.has(roll)) errors.push({ field: 'rollNo', message: `Same roll number as row ${seenRoll.get(roll)}` });
          seenRoll.set(roll, row.rowNo);
        }
        const section = imp.sectionId ? null : f.section;
        if (!imp.sectionId && !section) errors.push({ field: 'section', message: 'Section is missing' });
        if (section && !sectionNames.has(section)) errors.push({ field: 'section', message: `Section ${section} does not exist this term` });
      }
      if (kind === 'staff' && f.role && !['faculty', 'programme admin', 'programme_admin', 'admin'].includes(f.role.toLowerCase())) {
        errors.push({ field: 'role', message: 'Role must be faculty' });
      }
      if (errors.length) bad++;
      if (JSON.stringify(errors) !== JSON.stringify(row.errors)) updates.push(this.db.importRow.update({ where: { id: row.id }, data: { errors: errors as object[] } }));
      if (updates.length >= 20) await Promise.all(updates.splice(0));
    }
    await Promise.all(updates);
    const totals = { rows: imp.rows.length, valid: imp.rows.length - bad, invalid: bad };
    await this.db.import.update({ where: { id: importId }, data: { status: 'validated', totals } });
    return totals;
  }

  async commit(importId: string, adminName: string) {
    const imp = await this.db.import.update({ where: { id: importId }, data: { status: 'committing' }, include: { programme: true, rows: { orderBy: { rowNo: 'asc' } } } });
    const p = imp.programme;
    const term = await this.db.term.findFirst({ where: { programmeId: p.id, status: 'active' } });
    const allSections = term ? await this.db.section.findMany({ where: { course: { termId: term.id } } }) : [];
    const batchOfSection = imp.sectionId ? allSections.find((s) => s.id === imp.sectionId)?.batch ?? allSections.find((s) => s.id === imp.sectionId)?.name : null;
    let added = 0, skipped = 0;
    const todo = imp.rows.filter((r) => !r.skipped && !(r.errors as unknown[]).length);
    skipped = imp.rows.length - todo.length;
    // 5 rows at a time: each row is several round trips to Supabase (auth admin API + DB).
    for (let i = 0; i < todo.length; i += 5) {
      await Promise.all(todo.slice(i, i + 5).map((row) => this.commitRow(imp, row, allSections, batchOfSection, adminName)));
      added += Math.min(5, todo.length - i);
    }
    const totals = { ...(imp.totals as object), added, skipped };
    await this.db.import.update({ where: { id: importId }, data: { status: 'committed', totals } });
    return totals;
  }

  private async commitRow(imp: Import & { programme: { id: string; name: string; institutionId: string } }, row: ImportRow,
    allSections: { id: string; name: string; batch: string | null }[], batchOfSection: string | null | undefined, adminName: string) {
    const p = imp.programme;
    const f = this.fields(imp, row);
    const email = f.email.toLowerCase();
    if (imp.kind === 'students') {
      const batch = batchOfSection ?? f.section;
      const sections = allSections.filter((s) => (s.batch ?? s.name) === batch || s.name === batch);
      const { id, created } = await this.accounts.ensureUser({ institutionId: p.institutionId, email, name: f.name, rollNo: f.rollNo.toUpperCase(), status: 'active', role: 'student', createAuth: imp.sendInvites });
      await Promise.all([
        imp.sendInvites && !created ? this.accounts.ensureAuth(id, email, f.name) : null,
        this.accounts.member(id, 'student', p.id),
        this.db.enrolment.createMany({ data: sections.map((s) => ({ sectionId: s.id, userId: id, importId: imp.id })), skipDuplicates: true }),
        this.db.enrolment.updateMany({ where: { userId: id, sectionId: { in: sections.map((s) => s.id) }, status: 'removed' }, data: { status: 'active' } }),
        this.db.importRow.update({ where: { id: row.id }, data: { userId: id, createdUser: created } }),
        imp.sendInvites ? this.email.send(email, 'invite.student', `You're on ProjX for ${p.name}`, [
          `Hello ${f.name},`, `${adminName} has added you to ProjX for ${p.name} (${batch}).`, 'Sign in with this email address. We will send you a one-time code.',
        ], { label: 'Sign in to ProjX', url: `${env.WEB_ORIGIN}/login` }) : null,
      ]);
    } else {
      const { id, created } = await this.accounts.ensureUser({ institutionId: p.institutionId, email, name: f.name, status: 'invited', role: 'faculty', createAuth: true });
      await Promise.all([
        this.accounts.member(id, 'faculty', p.id),
        this.db.importRow.update({ where: { id: row.id }, data: { userId: id, createdUser: created } }),
        imp.sendInvites ? this.db.staffInvite.create({ data: { programmeId: p.id, userId: id, email, name: f.name, role: 'faculty', invitedBy: imp.createdBy, expiresAt: new Date(Date.now() + 7 * 864e5) } }) : null,
        imp.sendInvites ? this.email.send(email, 'invite.staff', "You're invited to ProjX as faculty", [
          `Hello ${f.name},`, `${adminName} has invited you to ProjX as faculty for ${p.name}.`, 'Sign in with this email address. This invite expires in 7 days.',
        ], { label: 'Sign in to ProjX', url: `${env.WEB_ORIGIN}/login` }) : null,
      ]);
    }
  }

  /** Reverses an import: removes enrolments it created, and users it created who have not signed in yet. */
  async undo(importId: string) {
    const imp = await this.db.import.findUniqueOrThrow({ where: { id: importId }, include: { rows: true } });
    await this.db.enrolment.deleteMany({ where: { importId } });
    let removedUsers = 0, keptUsers = 0;
    for (const r of imp.rows.filter((r) => r.createdUser && r.userId)) {
      const u = await this.db.user.findUnique({ where: { id: r.userId! } });
      if (!u) continue;
      if (u.lastLoginAt) { keptUsers++; continue; }
      await this.db.staffInvite.deleteMany({ where: { userId: u.id } });
      await this.db.user.delete({ where: { id: u.id } });
      await this.accounts.deleteAuth(u.id);
      removedUsers++;
    }
    await this.db.import.update({ where: { id: importId }, data: { status: 'undone', undoneAt: new Date(), totals: { ...(imp.totals as object), removedUsers, keptUsers } } });
    return { removedUsers, keptUsers };
  }
}
