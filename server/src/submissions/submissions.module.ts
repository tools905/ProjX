import { Module } from '@nestjs/common';
import { EmailService } from '../common/email.service';
import { FacultyWorkController } from './faculty-work.controller';
import { StudentSubmissionController } from './student-submission.controller';
import { StudentTeamsController } from './student-teams.controller';
import { SubmissionService } from './submission.service';
import { TrackerService } from './tracker.service';
import { WorkService } from './work.service';

/** M3: teams, submission, receipts, claims, tracker and nudges. */
@Module({
  controllers: [StudentTeamsController, StudentSubmissionController, FacultyWorkController],
  providers: [WorkService, SubmissionService, TrackerService, EmailService],
  exports: [WorkService, SubmissionService, TrackerService],
})
export class SubmissionsModule {}
