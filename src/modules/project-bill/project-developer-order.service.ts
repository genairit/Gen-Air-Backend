import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import {
  sumDeveloperOrders,
  summarizeAgreedPrices,
  toBuildingDeveloperDetails,
} from './utilities/developer-order-total.utility';

import { Transaction } from 'sequelize';
import { SetAgreedPricesDto } from './dto/set-agreed-prices.dto';
import { ProjectDeveloperOrder } from './entities/project-developer-order.entity';
import { CreateProjectDeveloperOrderDto } from './dto/project-developer-order.dto';
import { ProjectMilestoneTriggerService } from './project-milestone-trigger.service';
import { ProjectDeveloperOrderRepository } from './project-developer-order.repository';
import { UpdateProjectDeveloperOrderDto } from './dto/update-project-developer-order.dto';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import type { IProjectDeveloperOrdersRead } from './interfaces/project-developer-order.interface';

@Injectable()
export class ProjectDeveloperOrderService {
  constructor(
    private readonly repository: ProjectDeveloperOrderRepository,
    private readonly transactions: DatabaseTransactionService,
    private readonly milestones: ProjectMilestoneTriggerService,
  ) {}

  async list(projectId: string): Promise<IProjectDeveloperOrdersRead> {
    const building = await this.requireBuilding(projectId);
    const [orders, agreedPrices] = await Promise.all([
      this.repository.findByProject(projectId),
      this.repository.findAgreedPrices(projectId),
    ]);
    const total = sumDeveloperOrders(orders);

    return {
      orders,
      total,
      details: toBuildingDeveloperDetails(building),
      agreedPrices: summarizeAgreedPrices(agreedPrices, total),
    };
  }

  async setAgreedPrices(
    projectId: string,
    input: SetAgreedPricesDto,
  ): Promise<IProjectDeveloperOrdersRead> {
    await this.requireBuilding(projectId);

    const ids = input.prices.map((price) => price.apartmentId);

    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('An apartment appears more than once');
    }

    await this.transactions.run(async (transaction) => {
      const missing = await this.repository.setAgreedPrices(
        projectId,
        input.prices,
        transaction,
      );

      if (missing.length > 0) {
        throw new BadRequestException(
          `Apartments not found in this building: ${missing.join(', ')}`,
        );
      }
    });

    return this.list(projectId);
  }

  async total(projectId: string): Promise<number | null> {
    const orders = await this.repository.findByProject(projectId);

    return sumDeveloperOrders(orders);
  }

  async create(
    projectId: string,
    input: CreateProjectDeveloperOrderDto,
  ): Promise<ProjectDeveloperOrder> {
    await this.requireBuilding(projectId);

    return this.transactions.run(async (transaction) => {
      const existing = await this.repository.findByProject(
        projectId,
        transaction,
      );
      const isMain = input.isMain === true || existing.length === 0;

      if (isMain) {
        await this.repository.clearMain(projectId, transaction);
      }

      await this.milestones.reach(projectId, 'sign', transaction);

      return this.repository.create(
        {
          projectId,
          isMain,
          amount: input.amount,
          notes: input.notes ?? null,
          orderDate: input.orderDate ?? null,
          reference: input.reference ?? null,
        },
        transaction,
      );
    });
  }

  async update(
    projectId: string,
    id: string,
    changes: UpdateProjectDeveloperOrderDto,
  ): Promise<ProjectDeveloperOrder> {
    return this.transactions.run(async (transaction) => {
      const order = await this.requireOrder(projectId, id, transaction);

      if (changes.isMain === false && order.isMain) {
        throw new BadRequestException(
          'A building needs a main developer order; mark another order as main instead',
        );
      }

      if (changes.isMain === true && !order.isMain) {
        await this.repository.clearMain(projectId, transaction);
      }

      return order.update(changes, { transaction });
    });
  }

  async delete(projectId: string, id: string): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const order = await this.requireOrder(projectId, id, transaction);
      await order.destroy({ transaction });

      if (!order.isMain) {
        return;
      }

      const [next] = await this.repository.findByProject(
        projectId,
        transaction,
      );

      if (next) {
        await next.update({ isMain: true }, { transaction });
      }
    });
  }

  private async requireBuilding(projectId: string) {
    const building = await this.repository.findBuilding(projectId);

    if (!building) {
      throw new NotFoundException(`Project ${projectId} was not found`);
    }

    return building;
  }

  private async requireOrder(
    projectId: string,
    id: string,
    transaction: Transaction,
  ) {
    const order = await this.repository.findInProject(
      projectId,
      id,
      transaction,
    );

    if (!order) {
      throw new NotFoundException(`Developer order ${id} was not found`);
    }

    return order;
  }
}
