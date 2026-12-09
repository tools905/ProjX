import { Module } from '@nestjs/common';
import { EmailService } from '../common/email.service';
import { EvaluationModule } from '../evaluation/evaluation.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { FacultyVivaController, StudentVivaController, StudentVivaSetupController } from './viva.controller';
import { VivaService } from './viva.service';

/** AI viva (pilot, 6 Dec 2026). */
@Module({
  imports: [EvaluationModule, SubmissionsModule],
  controllers: [StudentVivaController, FacultyVivaController, StudentVivaSetupController],
  providers: [VivaService, EmailService],
  exports: [VivaService],
})
export class VivaModule {}
