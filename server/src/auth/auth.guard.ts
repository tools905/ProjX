import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES, can, type Action, type Role } from '@projx/shared';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { DB, type Db } from '../common/db';
import { ApiException, forbidden, unauthenticated } from '../common/errors';
import { env } from '../env';
import { CAN, IS_PUBLIC } from './decorators';
import type { AuthedRequest } from './request-context';

const jwks = createRemoteJWKSet(new URL(`${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`));
const secret = env.SUPABASE_JWT_SECRET ? new TextEncoder().encode(env.SUPABASE_JWT_SECRET) : null;

async function verify(token: string): Promise<JWTPayload> {
  const opts = { issuer: `${env.SUPABASE_URL}/auth/v1`, audience: 'authenticated' };
  try {
    return (await jwtVerify(token, jwks, opts)).payload;
  } catch (e) {
    if (!secret) throw e;
    return (await jwtVerify(token, secret, opts)).payload; // legacy HS256 projects
  }
}

type Loaded = { at: number; u: { id: string; email: string; name: string; status: string; activeRole: Role | null; institutionId: string; institution: { name: string }; memberships: { role: Role }[] } };
const CACHE_MS = 30_000;
const cache = new Map<string, Loaded>();
/** Drop a user's cached auth context (after a role switch, deactivation, etc.). */
export const forgetUser = (id: string) => cache.delete(id);

/** Verifies the Supabase JWT, loads user + memberships (cached 30 s), then applies @Can(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(Reflector) private reflector: Reflector, @Inject(DB) private db: Db) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) throw unauthenticated();
    let sub: string;
    try {
      sub = String((await verify(token)).sub);
    } catch {
      throw unauthenticated('Your session has expired. Please sign in again.');
    }
    let hit = cache.get(sub);
    let fresh = false; // loaded from the DB on this request (not from the 30 s cache)
    if (!hit || Date.now() - hit.at > CACHE_MS) {
      fresh = true;
      const row = await this.db.user.findUnique({ where: { id: sub }, include: { institution: { select: { name: true } }, memberships: { select: { role: true } } } });
      hit = row ? { at: Date.now(), u: row } : undefined;
      if (hit && row!.status === 'active') cache.set(sub, hit);
    }
    const u = hit?.u;
    if (!u) throw new ApiException('NOT_ENROLLED', 'This account is not registered with ProjX.', HttpStatus.FORBIDDEN);
    if (u.status === 'deactivated') throw new ApiException('NOT_ENROLLED', 'Your ProjX access has been turned off. Contact your programme office.', HttpStatus.FORBIDDEN);
    // Signing in accepts pending staff invites (BR-48): new accounts become active; existing
    // users who were invited again (e.g. re-added faculty) get the invite marked accepted.
    const invites = fresh || u.status === 'invited'
      ? await this.db.staffInvite.findMany({ where: { userId: u.id, status: 'pending' }, orderBy: { createdAt: 'desc' } }) : [];
    if (u.status === 'invited' && (!invites.length || invites[0].expiresAt < new Date())) {
      throw new ApiException('NOT_ENROLLED', 'Your invite has expired. Ask your programme office to resend it.', HttpStatus.FORBIDDEN);
    }
    const live = invites.filter((i) => i.expiresAt >= new Date());
    if (live.length) {
      await this.db.$transaction([
        this.db.staffInvite.updateMany({ where: { id: { in: live.map((i) => i.id) } }, data: { status: 'accepted' } }),
        this.db.user.update({ where: { id: u.id }, data: { status: 'active' } }),
        ...live.filter((i) => i.role === 'programme_admin').map((i) => this.db.programme.updateMany({ where: { id: i.programmeId, adminId: null }, data: { adminId: u.id } })),
      ]);
      u.status = 'active';
      forgetUser(u.id);
    }
    const roles = ROLES.filter((r) => u.memberships.some((m) => m.role === r));
    if (!roles.length) throw new ApiException('NOT_ENROLLED', 'This account has no role in ProjX.', HttpStatus.FORBIDDEN);
    const header = req.headers['x-active-role'] as Role | undefined;
    const pick: Role = header && roles.includes(header) ? header : u.activeRole && roles.includes(u.activeRole) ? u.activeRole : roles[0];
    req.user = { id: sub, email: u.email, name: u.name, institutionId: u.institutionId, institution: u.institution.name, roles, activeRole: pick };

    const action = this.reflector.getAllAndOverride<Action | undefined>(CAN, targets);
    if (action && !can(pick, action)) throw forbidden();
    return true;
  }
}
