import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { QuotationService } from './quotation.service';
import { UserModule } from '@Modules/user/user.module';
import { QuotationRepository } from './quotation.repository';
import { QuotationController } from './quotation.controller';
import { QuotationPdfService } from './quotation-pdf.service';
import { TaskDataModule } from '@Modules/task/task-data.module';
import { ProjectModule } from '@Modules/project/project.module';
import { CustomerModule } from '@Modules/customer/customer.module';
import { UnitStatusSyncService } from './unit-status-sync.service';
import { QuotationExportService } from './quotation-export.service';
import { DatabaseModule } from '@Providers/database/database.module';
import { UserRoleModule } from '@Modules/user-role/user-role.module';
import { ArchitectPlanReader } from './architect-plan-reader.service';
import { ArchitectQuotationService } from './architect-quotation.service';
import { QuotationSelectionService } from './quotation-selection.service';
import { QuotationOrderTaskService } from './quotation-order-task.service';
import { AppSettingModule } from '@Modules/app-setting/app-setting.module';
import { TaskQuotationLinksService } from './task-quotation-links.service';
import { ProjectBillModule } from '@Modules/project-bill/project-bill.module';
import { ActivityLogModule } from '@Modules/activity-log/activity-log.module';
import { ArchitectEstimateWriter } from './architect-estimate-writer.service';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import { UserProfileModule } from '@Modules/user-profile/user-profile.module';
import { ArchitectPlanPricingService } from './architect-plan-pricing.service';
import { QuotationPdfSnapshotService } from './quotation-pdf-snapshot.service';
import { GoogleDriveModule } from '@Providers/google-drive/google-drive.module';
import { QuotationApprovalTaskService } from './quotation-approval-task.service';
import { ProjectDriveModule } from '@Modules/project-drive/project-drive.module';
import { QuotationRuleModule } from '@Modules/quotation-rule/quotation-rule.module';
import { CatalogueItemModule } from '@Modules/catalogue-item/catalogue-item.module';
import { QuotationItemModule } from '@Modules/quotation-item/quotation-item.module';
import { ArchitectPlanProcessingService } from './architect-plan-processing.service';
import { RolePermissionModule } from '@Modules/role-permission/role-permission.module';
import { PublicationService } from '@Modules/quotation-publication/publication.service';
import { QuotationCustomerDeliveryService } from './quotation-customer-delivery.service';
import { QuotationProjectModule } from '@Modules/quotation-project/quotation-project.module';
import { QuotationSectionModule } from '@Modules/quotation-section/quotation-section.module';
import { CommercialIntakeRepository } from './commercial-pricing/commercial-intake.repository';
import { PublicationBrokerService } from '@Modules/quotation-publication/publication-broker.service';
import { CatalogueItemUsageModule } from '@Modules/catalogue-item-usage/catalogue-item-usage.module';
import { PublicationExecutorService } from '@Modules/quotation-publication/publication-executor.service';
import { PublicationDestinationModule } from '@Modules/quotation-publication/publication-destination.module';
import { EngineeringEstimateRepository } from '@Modules/engineering-estimate/engineering-estimate.repository';
import { QuotationEmailTransport } from '@Modules/quotation-execution-email/quotation-email-transport.service';

@Module({
  imports: [
    ConfigModule,
    ActivityLogModule,
    RolePermissionModule,
    PublicationDestinationModule,
    GoogleDriveModule,
    DatabaseModule,
    QuotationRuleModule,
    CustomerModule,
    ProjectModule,
    ProjectBillModule,
    AppSettingModule,
    TaskDataModule,
    ProjectDriveModule,
    CatalogueItemModule,
    CatalogueItemUsageModule,
    QuotationItemModule,
    QuotationSectionModule,
    QuotationProjectModule,
    UserModule,
    UserProfileModule,
    UserRoleModule,
  ],
  controllers: [QuotationController],
  providers: [
    QuotationOrderTaskService,
    QuotationApprovalTaskService,
    ArchitectEstimateWriter,
    EngineeringEstimateRepository,
    QuotationService,
    QuotationExportService,
    ArchitectQuotationService,
    ArchitectAnalysisRepository,
    CommercialIntakeRepository,
    ArchitectPlanReader,
    ArchitectPlanPricingService,
    ArchitectPlanProcessingService,
    QuotationCustomerDeliveryService,
    UnitStatusSyncService,
    QuotationEmailTransport,
    TaskQuotationLinksService,
    QuotationRepository,
    QuotationSelectionService,
    QuotationPdfService,
    QuotationPdfSnapshotService,
    PublicationService,
    PublicationBrokerService,
    PublicationExecutorService,
  ],
  exports: [QuotationService, QuotationPdfService],
})
export class QuotationModule {}
