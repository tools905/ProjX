import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators';
import type { AuthUser } from '../auth/request-context';
import { QueueService } from './queue.service';

/** Status of a job the caller started. Clients poll this (docs/build/README.md). */
@Controller('v1/jobs')
export class JobsController {
  constructor(@Inject(QueueService) private q: QueueService) {}

  @Get(':queue/:id')
  async get(@CurrentUser() u: AuthUser, @Param('queue') queue: string, @Param('id') id: string) {
    const job = await this.q.get(queue, id).catch(() => null);
    if (!job || job.data?.ownerId !== u.id) throw new NotFoundException();
    const state = job.state === 'completed' ? 'completed' : job.state === 'failed' ? 'failed' : job.state === 'active' ? 'active' : 'queued';
    return { id: job.id, queue, state, output: job.output ?? null };
  }
}
