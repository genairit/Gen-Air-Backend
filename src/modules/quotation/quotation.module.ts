import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { QuotationService } from './quotation.service';
import { UserModule } from '@Modules/user/user.module';
import { QuotationRepository } from './quotation.repository';
import { QuotationController } from './quotation.controller';
import { QuotationPdfService } from './quotation-pdf.service';
import { ProjectModule } from '@Modules/project/project.module';
import { CustomerModule } from '@Modules/customer/customer.module';
import { DatabaseModule } from '@Providers/database/database.module';
import { UserRoleModule } from '@Modules/user-role/user-role.module';
import { ArchitectPlanReader } from './architect-plan-reader.service';
import { ArchitectQuotationService } from './architect-quotation.service';
import { QuotationSelectionService } from './quotation-selection.service';
import { TaskQuotationLinksService } from './task-quotation-links.service';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import { ArchitectPlanPricingService } from './architect-plan-pricing.service';
import { QuotationPdfSnapshotService } from './quotation-pdf-snapshot.service';
import { GoogleDriveModule } from '@Providers/google-drive/google-drive.module';
import { ProjectDriveModule } from '@Modules/project-drive/project-drive.module';
import { QuotationRuleModule } from '@Modules/quotation-rule/quotation-rule.module';
import { CatalogueItemModule } from '@Modules/catalogue-item/catalogue-item.module';
import { QuotationItemModule } from '@Modules/quotation-item/quotation-item.module';
import { ArchitectPlanProcessingService } from './architect-plan-processing.service';
import { RolePermissionModule } from '@Modules/role-permission/role-permission.module';
import { PublicationService } from '@Modules/quotation-publication/publication.service';
import { CommercialDraftsService } from './commercial-pricing/commercial-drafts.service';
import { QuotationCustomerDeliveryService } from './quotation-customer-delivery.service';
import { QuotationProjectModule } from '@Modules/quotation-project/quotation-project.module';
import { QuotationSectionModule } from '@Modules/quotation-section/quotation-section.module';
import { CommercialIntakeRepository } from './commercial-pricing/commercial-intake.repository';
import { PublicationBrokerService } from '@Modules/quotation-publication/publication-broker.service';
import { CatalogueItemUsageModule } from '@Modules/catalogue-item-usage/catalogue-item-usage.module';
import { PublicationExecutorService } from '@Modules/quotation-publication/publication-executor.service';
import { CommercialDriveReconciliation } from './commercial-pricing/commercial-drive-reconciliation.service';
import { PublicationDestinationModule } from '@Modules/quotation-publication/publication-destination.module';
import { QuotationEmailTransport } from '@Modules/quotation-execution-email/quotation-email-transport.service';

@Module({
  imports: [
    ConfigModule,
    RolePermissionModule,
    PublicationDestinationModule,
    GoogleDriveModule,
    DatabaseModule,
    QuotationRuleModule,
    CustomerModule,
    ProjectModule,
    ProjectDriveModule,
    CatalogueItemModule,
    CatalogueItemUsageModule,
    QuotationItemModule,
    QuotationSectionModule,
    QuotationProjectModule,
    UserModule,
    UserRoleModule,
  ],
  controllers: [QuotationController],
  providers: [
    QuotationService,
    ArchitectQuotationService,
    ArchitectAnalysisRepository,
    CommercialIntakeRepository,
    CommercialDraftsService,
    CommercialDriveReconciliation,
    ArchitectPlanReader,
    ArchitectPlanPricingService,
    ArchitectPlanProcessingService,
    QuotationCustomerDeliveryService,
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
  exports: [QuotationService],
})
export class QuotationModule {}
