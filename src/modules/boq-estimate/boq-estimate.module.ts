import { Module } from '@nestjs/common';
import { BoqEstimateService } from './boq-estimate.service';
import { TaskDataModule } from '@Modules/task/task-data.module';
import { BoqEstimateController } from './boq-estimate.controller';
import { BoqEstimateTaskService } from './boq-estimate-task.service';
import { DatabaseModule } from '@Providers/database/database.module';
import { QuotationModule } from '@Modules/quotation/quotation.module';
import { BoqEstimateDriveService } from './boq-estimate-drive.service';
import { BoqEstimateExportService } from './boq-estimate-export.service';
import { BoqEstimateArchitectService } from './boq-estimate-architect.service';
import { BoqEstimateQuotationService } from './boq-estimate-quotation.service';
import { ProjectDriveModule } from '@Modules/project-drive/project-drive.module';

@Module({
  imports: [
    DatabaseModule,
    TaskDataModule,
    QuotationModule,
    ProjectDriveModule,
  ],
  controllers: [BoqEstimateController],
  providers: [
    BoqEstimateService,
    BoqEstimateExportService,
    BoqEstimateQuotationService,
    BoqEstimateDriveService,
    BoqEstimateTaskService,
    BoqEstimateArchitectService,
  ],
})
export class BoqEstimateModule {}
