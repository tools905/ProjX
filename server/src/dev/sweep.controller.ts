import { Controller, Inject, NotFoundException, Post } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { env } from '../env';
import { TrackerService } from '../submissions/tracker.service';

/** Dev/staging only: run the every-minute sweep now (tests use it instead of waiting). Off unless DEV_OUTBOX_ENABLED=true. */
@Public()
@Controller('v1/dev/sweep')
export class SweepController {
  constructor(@Inject(TrackerService) private tracker: TrackerService) {}

  @Post()
  run() {
    if (!env.DEV_OUTBOX_ENABLED) throw new NotFoundException();
    return this.tracker.sweep();
  }
}
