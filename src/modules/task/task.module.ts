import { Module } from '@nestjs/common';
import { TaskService } from './task.service';
import { TaskController } from './task.controller';
import { TaskDataModule } from './task-data.module';
import { UserModule } from '@Modules/user/user.module';
import { ProjectModule } from '@Modules/project/project.module';
import { DatabaseModule } from '@Providers/database/database.module';
import { QuotationModule } from '@Modules/quotation/quotation.module';
import { ActivityLogModule } from '@Modules/activity-log/activity-log.module';
import { EngineeringFileService } from './engineering-file/engineering-file.service';
import { EngineeringFileRepository } from './engineering-file/engineering-file.repository';
import { EngineeringFileController } from './engineering-file/engineering-file.controller';

@Module({
  imports: [
    ActivityLogModule,
    QuotationModule,
    DatabaseModule,
    TaskDataModule,
    ProjectModule,
    UserModule,
  ],
  controllers: [TaskController, EngineeringFileController],
  providers: [TaskService, EngineeringFileService, EngineeringFileRepository],
  exports: [TaskService],
})
export class TaskModule {}
