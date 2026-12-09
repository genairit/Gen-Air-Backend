import {
  EngineeringDrawingController,
  EngineeringDrawingListController,
} from './engineering-drawing.controller';

import { Module } from '@nestjs/common';
import { PlanTaskSyncService } from './plan-task-sync.service';
import { DatabaseModule } from '@Providers/database/database.module';
import { EngineeringDrawingService } from './engineering-drawing.service';
import { AppSettingModule } from '@Modules/app-setting/app-setting.module';
import { ProjectBillModule } from '@Modules/project-bill/project-bill.module';
import { ActivityLogModule } from '@Modules/activity-log/activity-log.module';
import { EngineeringDrawingRepository } from './engineering-drawing.repository';
import { ProjectDriveModule } from '@Modules/project-drive/project-drive.module';

@Module({
  imports: [
    DatabaseModule,
    ProjectDriveModule,
    ActivityLogModule,
    AppSettingModule,
    ProjectBillModule,
  ],
  controllers: [EngineeringDrawingListController, EngineeringDrawingController],
  providers: [
    EngineeringDrawingRepository,
    EngineeringDrawingService,
    PlanTaskSyncService,
  ],
  exports: [EngineeringDrawingService],
})
export class EngineeringDrawingModule {}
