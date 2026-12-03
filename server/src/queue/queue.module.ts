import { Global, Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { MailerService } from './mailer.service';
import { QueueService } from './queue.service';

@Global()
@Module({ controllers: [JobsController], providers: [QueueService, MailerService], exports: [QueueService, MailerService] })
export class QueueModule {}
