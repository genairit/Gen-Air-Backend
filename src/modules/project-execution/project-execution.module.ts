import { Module } from '@nestjs/common';
import { DatabaseModule } from '@Providers/database/database.module';
import { ProjectExecutionService } from './project-execution.service';
import { ProjectExecutionController } from './project-execution.controller';
import { ProjectExecutionDueService } from './project-execution-due.service';
import { ActivityLogModule } from '@Modules/activity-log/activity-log.module';
import { ProjectExecutionExportService } from './project-execution-export.service';

@Module({
  imports: [DatabaseModule, ActivityLogModule],
  controllers: [ProjectExecutionController],
  providers: [
    ProjectExecutionService,
    ProjectExecutionExportService,
    ProjectExecutionDueService,
  ],
})
export class ProjectExecutionModule {}
