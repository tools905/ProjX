import { Module } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { EmailService } from '../common/email.service';
import { SubmissionsModule } from '../submissions/submissions.module';
import { EvaluationService } from './evaluation.service';
import { LinkCheckService } from './link-check.service';
import { ResultsController, StudentGradesController } from './results.controller';
import { TruthService } from './truth.service';
import { SetupController } from './setup.controller';
import { OversightController } from './oversight.controller';
import { InsightsController } from './insights.controller';
import { ReportsService } from './reports.service';
import { ScopeService } from '../common/scope.service';
import { AssessmentsModule } from '../assessments/assessments.module';
import { LinkRunService } from '../linkrun/link-run.service';
import { IntegrityService } from './integrity.service';
import { AccreditationController } from './accreditation.controller';

/** Pilot: source of truth, AI evaluation, ranking, grievances. */
@Module({
  imports: [SubmissionsModule, AssessmentsModule],
  controllers: [AccreditationController, ResultsController, StudentGradesController, SetupController, OversightController, InsightsController],
  providers: [AiService, TruthService, EvaluationService, IntegrityService, LinkCheckService, LinkRunService, EmailService, ReportsService, ScopeService],
  exports: [AiService, TruthService, EvaluationService, LinkRunService],
})
export class EvaluationModule {}
