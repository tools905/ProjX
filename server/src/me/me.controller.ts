import { Body, Controller, Get, HttpStatus, Inject, Post } from '@nestjs/common';
import { ROLE_HOME, setActiveRoleSchema, type Me } from '@projx/shared';
import { forgetUser } from '../auth/auth.guard';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { DB, type Db } from '../common/db';
import { ApiException, forbidden } from '../common/errors';

@Controller('v1/me')
export class MeController {
  constructor(@Inject(DB) private db: Db) {}

  @Get()
  async me(@CurrentUser() u: AuthUser): Promise<Me> {
    await this.db.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
    return { user: { id: u.id, email: u.email, name: u.name, institution: u.institution }, roles: u.roles, activeRole: u.activeRole };
  }

  /** Switch the active role. Only roles the user holds are allowed. */
  @Post('active-role')
  async setActiveRole(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    const parsed = setActiveRoleSchema.safeParse(body);
    if (!parsed.success) throw new ApiException('VALIDATION', 'Unknown role.', HttpStatus.BAD_REQUEST, parsed.error.flatten());
    const role = parsed.data.role;
    if (!u.roles.includes(role)) throw forbidden('You do not hold this role.');
    await this.db.user.update({ where: { id: u.id }, data: { activeRole: role } });
    forgetUser(u.id);
    u.activeRole = role;
    return { activeRole: role, home: ROLE_HOME[role] };
  }
}
