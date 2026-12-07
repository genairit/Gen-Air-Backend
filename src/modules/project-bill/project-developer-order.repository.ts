import type {
  IAgreedPricesRow,
  TProjectDeveloperOrderWrite,
} from './interfaces/project-developer-order.interface';

import { Injectable } from '@nestjs/common';
import { Transaction, fn, col } from 'sequelize';
import { Project } from '@Modules/project/entities/project.entity';
import { ProjectDeveloperOrder } from './entities/project-developer-order.entity';

@Injectable()
export class ProjectDeveloperOrderRepository {
  findBuilding(projectId: string): Promise<Project | null> {
    return Project.findOne({ where: { id: projectId, parentProjectId: null } });
  }

  async findAgreedPrices(projectId: string): Promise<IAgreedPricesRow> {
    const row = await Project.findOne({
      raw: true,
      where: { parentProjectId: projectId },
      attributes: [
        [fn('COUNT', col('id')), 'apartmentCount'],
        [fn('COUNT', col('developer_agreed_price')), 'pricedApartmentCount'],
        [fn('SUM', col('developer_agreed_price')), 'sum'],
      ],
    });
    const aggregate = new Map(Object.entries(row ?? {}));

    return {
      sum: this.toNullableText(aggregate.get('sum')),
      apartmentCount: Number(aggregate.get('apartmentCount') ?? 0),
      pricedApartmentCount: Number(aggregate.get('pricedApartmentCount') ?? 0),
    };
  }

  private toNullableText(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
  }

  async setAgreedPrices(
    projectId: string,
    prices: { apartmentId: string; price: string }[],
    transaction: Transaction,
  ): Promise<string[]> {
    const missing: string[] = [];

    for (const { apartmentId, price } of prices) {
      const [updated] = await Project.update(
        { developerAgreedPrice: price },
        { where: { id: apartmentId, parentProjectId: projectId }, transaction },
      );

      if (updated === 0) {
        missing.push(apartmentId);
      }
    }

    return missing;
  }

  findByProject(
    projectId: string,
    transaction?: Transaction,
  ): Promise<ProjectDeveloperOrder[]> {
    return ProjectDeveloperOrder.findAll({
      where: { projectId },
      order: [
        ['isMain', 'DESC'],
        ['orderDate', 'ASC'],
        ['createdAt', 'ASC'],
      ],
      transaction,
    });
  }

  findInProject(
    projectId: string,
    id: string,
    transaction?: Transaction,
  ): Promise<ProjectDeveloperOrder | null> {
    return ProjectDeveloperOrder.findOne({
      where: { id, projectId },
      transaction,
    });
  }

  create(
    values: TProjectDeveloperOrderWrite,
    transaction: Transaction,
  ): Promise<ProjectDeveloperOrder> {
    return ProjectDeveloperOrder.create(values, { transaction });
  }

  async clearMain(projectId: string, transaction: Transaction): Promise<void> {
    await ProjectDeveloperOrder.update(
      { isMain: false },
      { where: { projectId, isMain: true }, transaction },
    );
  }
}
