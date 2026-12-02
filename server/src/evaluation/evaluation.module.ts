import { Module } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { EmailService } from '../common/email.service';
import { SubmissionsModule } from '../submissions/submissions.module';
import { EvaluationService } from './evaluation.service';
import { ResultsController, StudentGradesController } from './results.controller';
import { TruthService } from './truth.service';
import { SetupController } from './setup.controller';
import { AssessmentsModule } from '../assessments/assessments.module';

/** Pilot: source of truth, AI evaluation, ranking, grievances. */
@Module({
  imports: [SubmissionsModule, AssessmentsModule],
  controllers: [ResultsController, StudentGradesController, SetupController],
  providers: [AiService, TruthService, EvaluationService, EmailService],
  exports: [AiService, TruthService, EvaluationService],
})
export class EvaluationModule {}
