import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Role, UserStatus } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import { env } from '../env';
import { DB, type Db } from './db';
import { ApiException } from './errors';

/** Creates or finds people: Supabase auth account (optional) + ProjX user row + programme membership. */
@Injectable()
export class AccountsService {
  private sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  constructor(@Inject(DB) private db: Db) {}

  async assertDomain(institutionId: string, email: string) {
    const inst = await this.db.institution.findUniqueOrThrow({ where: { id: institutionId } });
    const domain = email.split('@')[1]?.toLowerCase();
    if (!inst.domainAllowlist.includes(domain)) {
      throw new ApiException('VALIDATION', `Use a university email (@${inst.domainAllowlist.join(', @')}).`, HttpStatus.BAD_REQUEST);
    }
  }

  /** Returns the user id, creating the auth account when needed. `created` = a new ProjX user was made. */
  async ensureUser(o: { institutionId: string; email: string; name: string; rollNo?: string | null; status: UserStatus; role: Role; createAuth: boolean }) {
    const email = o.email.trim().toLowerCase();
    const existing = await this.db.user.findUnique({ where: { email } });
    if (existing) return { id: existing.id, created: false };
    let id: string;
    if (o.createAuth) {
      const { data, error } = await this.sb.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name: o.name } });
      if (error) throw new ApiException('VALIDATION', `${email}: ${error.message}`, HttpStatus.BAD_REQUEST);
      id = data.user.id;
    } else {
      id = crypto.randomUUID(); // roster-only; an auth account with this id is created when invites are sent
    }
    await this.db.user.create({ data: { id, institutionId: o.institutionId, email, name: o.name, rollNo: o.rollNo ?? null, status: o.status, activeRole: o.role } });
    return { id, created: true };
  }

  /** Creates the auth account for a roster-only user, keeping the same id. */
  async ensureAuth(userId: string, email: string, name: string) {
    const { data } = await this.sb.auth.admin.getUserById(userId);
    if (data?.user) return;
    const { error } = await this.sb.auth.admin.createUser({ id: userId, email, email_confirm: true, user_metadata: { name } } as never);
    if (error && !/already/i.test(error.message)) throw new ApiException('VALIDATION', `${email}: ${error.message}`, HttpStatus.BAD_REQUEST);
  }

  async deleteAuth(userId: string) { await this.sb.auth.admin.deleteUser(userId).catch(() => undefined); }

  member(userId: string, role: Role, programmeId: string) {
    return this.db.membership.upsert({
      where: { userId_role_scopeType_scopeId: { userId, role, scopeType: 'programme', scopeId: programmeId } },
      create: { userId, role, scopeType: 'programme', scopeId: programmeId }, update: {},
    });
  }
}
