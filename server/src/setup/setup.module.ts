import { Module } from '@nestjs/common';
import { AccountsService } from '../common/accounts.service';
import { EmailService } from '../common/email.service';
import { ScopeService } from '../common/scope.service';
import { QueueModule } from '../queue/queue.module';
import { CourseOutcomesController } from './course-outcomes.controller';
import { DashboardController } from './dashboard.controller';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { PeopleController } from './people.controller';
import { ProgrammeController } from './programme.controller';
import { StudentsController } from './students.controller';
import { TermController } from './term.controller';
import { FacultyBatchesController } from './faculty-batches.controller';
import { FacultyCoursesController } from './faculty-courses.controller';

/** M1 programme setup. */
@Module({
  imports: [QueueModule],
  controllers: [ProgrammeController, TermController, PeopleController, StudentsController, ImportsController, CourseOutcomesController, DashboardController, FacultyBatchesController, FacultyCoursesController],
  providers: [ScopeService, AccountsService, EmailService, ImportsService],
})
export class SetupModule {}
