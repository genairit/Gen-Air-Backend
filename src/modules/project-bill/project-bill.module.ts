import { Module } from '@nestjs/common';
import { ProjectBillService } from './project-bill.service';
import { ProjectFinanceService } from './project-finance.service';
import { ProjectBillController } from './project-bill.controller';
import { ProjectBillRepository } from './project-bill.repository';
import { DatabaseModule } from '@Providers/database/database.module';
import { ProjectFinanceController } from './project-finance.controller';
import { ProjectDeveloperOrderService } from './project-developer-order.service';
import { ProjectPaymentMilestoneService } from './project-payment-milestone.service';
import { ProjectDeveloperOrderController } from './project-developer-order.controller';
import { ProjectDeveloperOrderRepository } from './project-developer-order.repository';
import { ProjectPaymentMilestoneController } from './project-payment-milestone.controller';
import { ProjectPaymentMilestoneRepository } from './project-payment-milestone.repository';

@Module({
  imports: [DatabaseModule],
  controllers: [
    ProjectBillController,
    ProjectFinanceController,
    ProjectDeveloperOrderController,
    ProjectPaymentMilestoneController,
  ],
  providers: [
    ProjectBillService,
    ProjectFinanceService,
    ProjectBillRepository,
    ProjectDeveloperOrderService,
    ProjectDeveloperOrderRepository,
    ProjectPaymentMilestoneService,
    ProjectPaymentMilestoneRepository,
  ],
})
export class ProjectBillModule {}
