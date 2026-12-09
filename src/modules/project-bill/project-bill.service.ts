import { ProjectBill } from './entities/project-bill.entity';
import { CreateProjectBillDto } from './dto/project-bill.dto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ProjectBillRepository } from './project-bill.repository';
import { UpdateProjectBillDto } from './dto/update-project-bill.dto';
import { summarizeBilling } from './utilities/project-billing.utility';
import { toMilestoneViews } from './utilities/project-milestone.utility';
import { toProjectBillWrite } from './utilities/project-bill-write.utility';
import type { IProjectBillingRead } from './interfaces/project-bill.interface';
import { ProjectDeveloperOrderService } from './project-developer-order.service';
import { ProjectPaymentMilestoneRepository } from './project-payment-milestone.repository';

@Injectable()
export class ProjectBillService {
  constructor(
    private readonly repository: ProjectBillRepository,
    private readonly milestones: ProjectPaymentMilestoneRepository,
    private readonly developerOrders: ProjectDeveloperOrderService,
  ) {}

  async getBilling(projectId: string): Promise<IProjectBillingRead> {
    await this.requireBuilding(projectId);
    const [bills, orderTotal, milestoneRows] = await Promise.all([
      this.repository.findByProject(projectId),
      this.developerOrders.total(projectId),
      this.milestones.findByProject(projectId),
    ]);
    const milestones = toMilestoneViews(
      milestoneRows.map((row) => row.get({ plain: true })),
      orderTotal,
    );

    return {
      bills,
      milestones,
      summary: summarizeBilling(bills, orderTotal, milestones),
    };
  }

  async create(
    projectId: string,
    input: CreateProjectBillDto,
  ): Promise<ProjectBill> {
    await this.requireBuilding(projectId);

    return this.repository.create(toProjectBillWrite(projectId, input));
  }

  async update(
    projectId: string,
    id: string,
    changes: UpdateProjectBillDto,
  ): Promise<ProjectBill> {
    const bill = await this.requireBill(projectId, id);

    return bill.update(changes);
  }

  async delete(projectId: string, id: string): Promise<void> {
    const bill = await this.requireBill(projectId, id);

    await bill.destroy();
  }

  private async requireBuilding(projectId: string) {
    const building = await this.repository.findBuilding(projectId);

    if (!building) {
      throw new NotFoundException(`Project ${projectId} was not found`);
    }

    return building;
  }

  private async requireBill(projectId: string, id: string) {
    const bill = await this.repository.findInProject(projectId, id);

    if (!bill) {
      throw new NotFoundException(`Bill ${id} was not found`);
    }

    return bill;
  }
}
