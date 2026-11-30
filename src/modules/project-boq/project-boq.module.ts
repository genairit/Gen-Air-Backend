import { Module } from '@nestjs/common';
import { LLM_PROVIDER } from '@Constants/llm.constant';
import { ProjectBoqService } from './project-boq.service';
import { ProjectBoqController } from './project-boq.controller';
import { ProjectBoqRepository } from './project-boq.repository';
import { ProjectModule } from '@Modules/project/project.module';
import { MaterialModule } from '@Modules/material/material.module';
import { CustomerModule } from '@Modules/customer/customer.module';
import { ProjectBoqJennyService } from './project-boq-jenny.service';
import { DatabaseModule } from '@Providers/database/database.module';
import { QuotationModule } from '@Modules/quotation/quotation.module';
import { ProjectBoqExportService } from './project-boq-export.service';
import { ProjectDriveModule } from '@Modules/project-drive/project-drive.module';
import { CatalogueItemModule } from '@Modules/catalogue-item/catalogue-item.module';
import { createJennyLlmProvider } from '@Modules/jenny/utilities/jenny-settings.utility';
import { EngineeringEstimateModule } from '@Modules/engineering-estimate/engineering-estimate.module';

@Module({
  imports: [
    DatabaseModule,
    ProjectModule,
    QuotationModule,
    MaterialModule,
    CustomerModule,
    ProjectDriveModule,
    CatalogueItemModule,
    EngineeringEstimateModule,
  ],
  controllers: [ProjectBoqController],
  providers: [
    ProjectBoqService,
    ProjectBoqRepository,
    ProjectBoqJennyService,
    ProjectBoqExportService,
    { provide: LLM_PROVIDER, useFactory: createJennyLlmProvider },
  ],
  exports: [ProjectBoqService],
})
export class ProjectBoqModule {}
