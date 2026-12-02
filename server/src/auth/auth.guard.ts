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

/** Verifies the Supabase JWT, loads user + memberships, then applies @Can(). */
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
    const u = await this.db.user.findUnique({ where: { id: sub }, include: { institution: true, memberships: { select: { role: true } } } });
    if (!u || u.status !== 'active') throw new ApiException('NOT_ENROLLED', 'This account is not registered with ProjX.', HttpStatus.FORBIDDEN);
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
