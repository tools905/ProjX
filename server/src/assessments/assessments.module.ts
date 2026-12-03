import { Module } from '@nestjs/common';
import { EmailService } from '../common/email.service';
import { ScopeService } from '../common/scope.service';
import { AssessmentsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';
import { StudentAssessmentsController } from './student-assessments.controller';
import { TruthService } from '../evaluation/truth.service';
import { SubmissionsModule } from '../submissions/submissions.module';

/** M2 assessment builder + student views. */
@Module({ imports: [SubmissionsModule], controllers: [AssessmentsController, StudentAssessmentsController], providers: [AssessmentsService, ScopeService, EmailService, TruthService], exports: [AssessmentsService] })
export class AssessmentsModule {}
