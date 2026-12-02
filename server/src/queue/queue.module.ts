import { Global, Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { QueueService } from './queue.service';

@Global()
@Module({ controllers: [JobsController], providers: [QueueService], exports: [QueueService] })
export class QueueModule {}
