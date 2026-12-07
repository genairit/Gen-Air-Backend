import { Module } from '@nestjs/common';
import { ProjectBillService } from './project-bill.service';
import { ProjectBillController } from './project-bill.controller';
import { ProjectBillRepository } from './project-bill.repository';
import { DatabaseModule } from '@Providers/database/database.module';
import { ProjectDeveloperOrderService } from './project-developer-order.service';
import { ProjectDeveloperOrderController } from './project-developer-order.controller';
import { ProjectDeveloperOrderRepository } from './project-developer-order.repository';

@Module({
  imports: [DatabaseModule],
  controllers: [ProjectBillController, ProjectDeveloperOrderController],
  providers: [
    ProjectBillService,
    ProjectBillRepository,
    ProjectDeveloperOrderService,
    ProjectDeveloperOrderRepository,
  ],
})
export class ProjectBillModule {}
