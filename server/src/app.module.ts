import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuthGuard } from './auth/auth.guard';
import { DbModule } from './common/db.module';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { OutboxController } from './dev/outbox.controller';
import { HealthController } from './health.controller';
import { MeController } from './me/me.controller';
import { NotificationsController } from './notifications/notifications.controller';
import { QueueModule } from './queue/queue.module';
import { SetupModule } from './setup/setup.module';
import { AssessmentsModule } from './assessments/assessments.module';
import { SweepController } from './dev/sweep.controller';
import { DemoLoginController } from './auth/demo-login.controller';
import { SubmissionsModule } from './submissions/submissions.module';
import { EvaluationModule } from './evaluation/evaluation.module';
import { VivaModule } from './viva/viva.module';
import { DemoSeedService } from './db/demo-seed.service';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]), DbModule, QueueModule, SetupModule, AssessmentsModule, SubmissionsModule, EvaluationModule, VivaModule],
  controllers: [HealthController, MeController, NotificationsController, OutboxController, SweepController, DemoLoginController],
  providers: [
    DemoSeedService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
