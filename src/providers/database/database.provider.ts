import { Provider } from '@nestjs/common';
import { ProviderNames } from './provider-names';
import { TypedLogger } from '@Logger/logger.service';
import { Task } from '@Modules/task/entities/task.entity';
import { User } from '@Modules/user/entities/user.entity';
import { Sequelize, SequelizeOptions } from 'sequelize-typescript';
import { Project } from '@Modules/project/entities/project.entity';
import { Customer } from '@Modules/customer/entities/customer.entity';
import { Material } from '@Modules/material/entities/material.entity';
import { UserRole } from '@Modules/user-role/entities/user-role.entity';
import { Quotation } from '@Modules/quotation/entities/quotation.entity';
import { Permission } from '@Modules/permission/entities/permission.entity';
import { ProjectBoq } from '@Modules/project-boq/entities/project-boq.entity';
import { AppSetting } from '@Modules/app-setting/entities/app-setting.entity';
import { Supplier } from '@Modules/supplier-agreement/entities/supplier.entity';
import { StockItem } from '@Modules/stock/entities/stock-item.entity';
import { ActivityLog } from '@Modules/activity-log/entities/activity-log.entity';
import { UserProfile } from '@Modules/user-profile/entities/user-profile.entity';
import { EnvironmentManager } from '../../utilities/environment-manager.utility';
import { ProjectType } from '@Modules/project-type/entities/project-type.entity';
import { ProjectBill } from '@Modules/project-bill/entities/project-bill.entity';
import { ProjectStage } from '@Modules/project-stage/entities/project-stage.entity';
import { QuotationRule } from '@Modules/quotation-rule/entities/quotation-rule.entity';
import { CatalogueItem } from '@Modules/catalogue-item/entities/catalogue-item.entity';
import { QuotationItem } from '@Modules/quotation-item/entities/quotation-item.entity';
import { ProjectMember } from '@Modules/project-member/entities/project-member.entity';
import { ProjectBoqLine } from '@Modules/project-boq/entities/project-boq-line.entity';
import { UserRoleAudit } from '@Modules/user-role-audit/entities/user-role-audit.entity';
import { PurchaseRecord } from '@Modules/purchase-record/entities/purchase-record.entity';
import { RolePermission } from '@Modules/role-permission/entities/role-permission.entity';
import { TaskStatusTransition } from '@Modules/task/entities/task-status-transition.entity';
import { ProjectDocument } from '@Modules/project-document/entities/project-document.entity';
import { CustomerContact } from '@Modules/customer-contact/entities/customer-contact.entity';
import { ProjectBoqRevision } from '@Modules/project-boq/entities/project-boq-revision.entity';
import { QuotationSection } from '@Modules/quotation-section/entities/quotation-section.entity';
import { QuotationProject } from '@Modules/quotation-project/entities/quotation-project.entity';
import { CatalogueItemMaterial } from '@Modules/material/entities/catalogue-item-material.entity';
import { QuotationCloneCommand } from '@Modules/quotation/entities/quotation-clone-command.entity';
import { PurchaseRecordLine } from '@Modules/purchase-record/entities/purchase-record-line.entity';
import { ProjectContactLink } from '@Modules/project-contact/entities/project-contact-link.entity';
import { PurchaseRecordEvent } from '@Modules/purchase-record/entities/purchase-record-event.entity';
import { ProjectDeveloperOrder } from '@Modules/project-bill/entities/project-developer-order.entity';
import { ProjectDocumentPage } from '@Modules/project-document/entities/project-document-page.entity';
import { QuotationLifecycleEvent } from '@Modules/quotation/entities/quotation-lifecycle-event.entity';
import { CatalogueItemUsage } from '@Modules/catalogue-item-usage/entities/catalogue-item-usage.entity';
import { ExecutionPlanTemplate } from '@Modules/execution-plan/entities/execution-plan-template.entity';
import { ProjectPaymentMilestone } from '@Modules/project-bill/entities/project-payment-milestone.entity';
import { PurchaseOrderLineTerm } from '@Modules/purchase-record/entities/purchase-order-line-term.entity';
import { DriveTemplateFolder } from '@Modules/drive-template-folder/entities/drive-template-folder.entity';
import { ExecutionPlanSubmission } from '@Modules/execution-plan/entities/execution-plan-submission.entity';
import { PurchaseRecordCorrection } from '@Modules/purchase-record/entities/purchase-record-correction.entity';
import { ProjectSupplierAgreement } from '@Modules/supplier-agreement/entities/project-supplier-agreement.entity';
import { CatalogueItemMaterialRevision } from '@Modules/material/entities/catalogue-item-material-revision.entity';
import { ProjectStageTransition } from '@Modules/project-stage-transition/entities/project-stage-transition.entity';
import { QuotationExecutionEmail } from '@Modules/quotation-execution-email/entities/quotation-execution-email.entity';
import { ProjectSupplierAgreementRevision } from '@Modules/supplier-agreement/entities/project-supplier-agreement-revision.entity';

const logger = new TypedLogger('DatabaseProvider');

const DEFAULT_DB_PORT = '5432';

export const buildSequelizeOptions = (): SequelizeOptions => {
  const dbName = EnvironmentManager.get('DB_NAME', { errorOnMissing: true });
  const dbUser = EnvironmentManager.get('DB_USER', { errorOnMissing: true });
  const dbPassword = EnvironmentManager.get('DB_PASS', {
    errorOnMissing: true,
  });
  const dbHost = EnvironmentManager.get('DB_HOST', { errorOnMissing: true });
  const dbPort = EnvironmentManager.get('DB_PORT', {
    defaultValue: DEFAULT_DB_PORT,
  });
  const useSSL = EnvironmentManager.get('DB_SSL') === 'true';
  const certificateAuthority = useSSL
    ? EnvironmentManager.get('DB_SSL_CA', { errorOnMissing: true })
    : null;

  return {
    host: dbHost,
    port: Number(dbPort),
    database: dbName,
    username: dbUser,
    password: dbPassword,
    dialect: 'postgres',
    logging: EnvironmentManager.get('DB_LOGGING') === 'true',
    timezone: 'UTC',
    define: { underscored: true, timestamps: true },
    pool: {
      min: 0,
      idle: 10000,
      acquire: 60000,
      max: Number(
        EnvironmentManager.get('MAX_CONNECTIONS', { defaultValue: '10' }),
      ),
    },
    ...(useSSL && {
      dialectOptions: {
        ssl: {
          require: true,
          ca: certificateAuthority,
          servername: dbHost,
          rejectUnauthorized: true,
        },
      },
    }),
  };
};

export const DatabaseProvider: Provider = {
  provide: ProviderNames.SEQUELIZE,
  useFactory: async () => {
    const sequelize = new Sequelize(buildSequelizeOptions());

    sequelize.addModels([
      Quotation,
      QuotationCloneCommand,
      QuotationLifecycleEvent,
      QuotationSection,
      QuotationProject,
      QuotationItem,
      CatalogueItem,
      Material,
      CatalogueItemMaterial,
      CatalogueItemMaterialRevision,
      CatalogueItemUsage,
      QuotationRule,
      Permission,
      RolePermission,
      Task,
      TaskStatusTransition,
      QuotationExecutionEmail,
      ExecutionPlanTemplate,
      ExecutionPlanSubmission,
      User,
      UserRole,
      UserRoleAudit,
      Project,
      ProjectBoq,
      ProjectBoqLine,
      ProjectBoqRevision,
      ProjectDocument,
      ProjectDocumentPage,
      ProjectBill,
      ProjectDeveloperOrder,
      ProjectPaymentMilestone,
      PurchaseRecord,
      PurchaseRecordLine,
      PurchaseOrderLineTerm,
      PurchaseRecordEvent,
      PurchaseRecordCorrection,
      Supplier,
      ProjectSupplierAgreement,
      ProjectSupplierAgreementRevision,
      Customer,
      CustomerContact,
      ProjectContactLink,
      ProjectType,
      ProjectStage,
      ProjectMember,
      AppSetting,
      ActivityLog,
      StockItem,
      UserProfile,
      DriveTemplateFolder,
      ProjectStageTransition,
    ]);

    try {
      await sequelize.authenticate();
      logger.info({ message: 'Connection to database has been established' });
    } catch (error) {
      logger.error({ error, message: 'Unable to connect to the database' });
      throw error;
    }

    return sequelize;
  },
};
