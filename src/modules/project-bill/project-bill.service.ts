import { ProjectBill } from './entities/project-bill.entity';
import { CreateProjectBillDto } from './dto/project-bill.dto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ProjectBillRepository } from './project-bill.repository';
import { UpdateProjectBillDto } from './dto/update-project-bill.dto';
import { summarizeBilling } from './utilities/project-billing.utility';
import { toProjectBillWrite } from './utilities/project-bill-write.utility';
import type { IProjectBillingRead } from './interfaces/project-bill.interface';
import { ProjectDeveloperOrderService } from './project-developer-order.service';

@Injectable()
export class ProjectBillService {
  constructor(
    private readonly repository: ProjectBillRepository,
    private readonly developerOrders: ProjectDeveloperOrderService,
  ) {}

  async getBilling(projectId: string): Promise<IProjectBillingRead> {
    await this.requireBuilding(projectId);
    const bills = await this.repository.findByProject(projectId);
    const orderTotal = await this.developerOrders.total(projectId);

    return {
      bills,
      summary: summarizeBilling(bills, orderTotal),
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
