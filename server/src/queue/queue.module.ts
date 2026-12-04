import { Global, Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { KeepAliveService } from './keep-alive.service';
import { MailerService } from './mailer.service';
import { QueueService } from './queue.service';

@Global()
@Module({ controllers: [JobsController], providers: [QueueService, MailerService, KeepAliveService], exports: [QueueService, MailerService] })
export class QueueModule {}
