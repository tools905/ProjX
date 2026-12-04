import { Controller, Get, Inject } from '@nestjs/common';
import { Public } from './auth/decorators';
import { DB, type Db } from './common/db';

@Public()
@Controller('v1/health')
export class HealthController {
  constructor(@Inject(DB) private db: Db) {}
  @Get()
  async health() {
    await this.db.$queryRaw`select 1`;
    return { ok: true, db: 'up', at: new Date().toISOString() };
  }
}
