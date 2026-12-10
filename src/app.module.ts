import { Module } from '@nestjs/common';
import { AppService } from './app.service';
import { AppController } from './app.controller';
import { TaskModule } from '@Modules/task/task.module';
import { AuthModule } from '@Modules/auth/auth.module';
import { UserModule } from '@Modules/user/user.module';
import { JennyModule } from '@Modules/jenny/jenny.module';
import { StockModule } from '@Modules/stock/stock.module';
import { TrashModule } from '@Modules/trash/trash.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { BackupModule } from '@Modules/backup/backup.module';
import { AddressModule } from '@Modules/address/address.module';
import { ProjectModule } from '@Modules/project/project.module';
import { TrackingModule } from '@Modules/tracking/tracking.module';
import { MaterialModule } from '@Modules/material/material.module';
import { CustomerModule } from '@Modules/customer/customer.module';
import { FollowUpModule } from '@Modules/follow-up/follow-up.module';
import { QuotationModule } from '@Modules/quotation/quotation.module';
import { DatabaseModule } from './providers/database/database.module';
import { NavCountsModule } from '@Modules/nav-counts/nav-counts.module';
import { AppSettingModule } from '@Modules/app-setting/app-setting.module';
import { ActivityLogModule } from '@Modules/activity-log/activity-log.module';
import { UserProfileModule } from '@Modules/user-profile/user-profile.module';
import { ProjectTypeModule } from '@Modules/project-type/project-type.module';
import { ProjectBillModule } from '@Modules/project-bill/project-bill.module';
import { BoqEstimateModule } from '@Modules/boq-estimate/boq-estimate.module';
import { ProjectDriveModule } from '@Modules/project-drive/project-drive.module';
import { ProjectStageModule } from '@Modules/project-stage/project-stage.module';
import { QuotationScanModule } from '@Modules/quotation-scan/quotation-scan.module';
import { ProjectMemberModule } from '@Modules/project-member/project-member.module';
import { ExecutionPlanModule } from '@Modules/execution-plan/execution-plan.module';
import { CustomerContactModule } from '@Modules/customer-contact/customer-contact.module';
import { ProjectProgressModule } from '@Modules/project-progress/project-progress.module';
import { ProjectExecutionModule } from '@Modules/project-execution/project-execution.module';
import { EngineeringDrawingModule } from '@Modules/engineering-drawing/engineering-drawing.module';
import { EngineeringEstimateModule } from '@Modules/engineering-estimate/engineering-estimate.module';
import { DriveTemplateFolderModule } from '@Modules/drive-template-folder/drive-template-folder.module';
import { EngineeringReferenceModule } from '@Modules/engineering-reference/engineering-reference.module';
import { ProjectQuestionnaireModule } from '@Modules/project-questionnaire/project-questionnaire.module';
import { CataloguePriceChangeModule } from '@Modules/catalogue-price-change/catalogue-price-change.module';
import { ProjectStageTransitionModule } from '@Modules/project-stage-transition/project-stage-transition.module';
import { QuotationExecutionEmailModule } from '@Modules/quotation-execution-email/quotation-execution-email.module';

@Module({
  imports: [
    DatabaseModule,
    MaterialModule,
    QuotationModule,
    EngineeringEstimateModule,
    QuotationExecutionEmailModule,
    ExecutionPlanModule,
    EngineeringDrawingModule,
    EventEmitterModule.forRoot(),
    AddressModule,
    AuthModule,
    CustomerModule,
    CustomerContactModule,
    DriveTemplateFolderModule,
    JennyModule,
    QuotationScanModule,
    ProjectModule,
    ProjectBillModule,
    ProjectDriveModule,
    ProjectMemberModule,
    ProjectStageModule,
    ProjectStageTransitionModule,
    ActivityLogModule,
    AppSettingModule,
    EngineeringReferenceModule,
    NavCountsModule,
    TrashModule,
    TrackingModule,
    FollowUpModule,
    ProjectQuestionnaireModule,
    BoqEstimateModule,
    BackupModule,
    CataloguePriceChangeModule,
    ProjectExecutionModule,
    ProjectProgressModule,
    StockModule,
    ProjectTypeModule,
    TaskModule,
    UserModule,
    UserProfileModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
