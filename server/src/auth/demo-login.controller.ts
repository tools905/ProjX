import { Body, Controller, Get, HttpStatus, Inject, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { DB, type Db } from '../common/db';
import { ApiException } from '../common/errors';
import { parse } from '../common/zod';
import { env } from '../env';
import { Public } from './decorators';

const demoDomains = () => env.DEMO_DOMAINS.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
export const isDemoEmail = (email: string) => demoDomains().includes(email.split('@')[1]?.toLowerCase() ?? '');

/**
 * Demo accounts sign in with one fixed code (DEMO_OTP, default 123456) so testers don't need a mailbox.
 * Only for seeded demo domains (DEMO_DOMAINS); real addresses always use Supabase's emailed code.
 * The API checks the code, then asks Supabase (admin) for a one-time sign-in token for that user; no email is sent.
 * Off with DEMO_LOGIN_ENABLED=false.
 */
@Public()
@Controller('v1/auth/demo')
export class DemoLoginController {
  private admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  constructor(@Inject(DB) private db: Db) {}

  /** What the login page shows: whether demo sign-in is on, the code, and which domains count as demo. */
  @Get()
  info() {
    return env.DEMO_LOGIN_ENABLED ? { enabled: true, code: env.DEMO_OTP, domains: demoDomains() } : { enabled: false, code: null, domains: [] };
  }

  /**
   * Is this a registered demo account? The login page asks before showing the code screen, so an unknown demo
   * address gets "isn't registered" at once, like a real address does (it was only told after Verify, 8 Dec 2026).
   * Demo domains only: demo accounts are listed on the login page anyway, so this reveals nothing new.
   */
  @Post('check')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async check(@Body() body: unknown) {
    const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email() }), body);
    if (!env.DEMO_LOGIN_ENABLED || !isDemoEmail(email)) throw new ApiException('FORBIDDEN', 'Demo sign-in is only for demo accounts.', HttpStatus.FORBIDDEN);
    const user = await this.db.user.findUnique({ where: { email } });
    return { registered: !!user && user.status !== 'deactivated' };
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async login(@Body() body: unknown) {
    const { email, code } = parse(z.object({ email: z.string().trim().toLowerCase().email(), code: z.string().trim().max(12) }), body);
    if (!env.DEMO_LOGIN_ENABLED || !isDemoEmail(email)) throw new ApiException('FORBIDDEN', 'Demo sign-in is only for demo accounts.', HttpStatus.FORBIDDEN);
    const a = Buffer.from(code), b = Buffer.from(env.DEMO_OTP);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new ApiException('VALIDATION', 'That code is wrong. Demo accounts use the code shown on the sign-in page.', HttpStatus.BAD_REQUEST);
    const user = await this.db.user.findUnique({ where: { email } });
    if (!user || user.status === 'deactivated') throw new ApiException('NOT_FOUND', 'There is no demo account with that email.', HttpStatus.NOT_FOUND);
    const { data, error } = await this.admin.auth.admin.generateLink({ type: 'magiclink', email });
    if (error || !data.properties?.email_otp) throw new ApiException('INTERNAL', 'Could not sign in the demo account. Try again.', HttpStatus.BAD_GATEWAY);
    return { token: data.properties.email_otp };
  }
}
