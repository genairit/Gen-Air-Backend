import {
  executionDue,
  type IApartmentPrice,
} from './project-execution-due.utility';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { ProviderNames } from '@Providers/database/provider-names';
import { ProjectExecutionService } from './project-execution.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

export interface IExecutionDueStage {
  pct: number;
  due: number;
  name: string;
}

/** Totals of the cumulative bill by the work done (prototype PTAB._bill KPIs). */
export interface IExecutionDueRead {
  due: number;
  total: number;
  /** Apartments with no agreed price: they add nothing to the totals. */
  withoutPrice: number;
  stages: IExecutionDueStage[];
}

@Injectable()
export class ProjectExecutionDueService {
  constructor(
    private readonly execution: ProjectExecutionService,
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async get(
    projectId: string,
    user: IAuthorizedUser,
  ): Promise<IExecutionDueRead> {
    const data = await this.execution.get(projectId, user);
    const prices = await this.prices(data.rows.map((row) => row.projectId));
    const summary = executionDue(data, prices);

    return {
      total: summary.total,
      due: summary.due,
      stages: data.stages.map((stage, index) => ({
        name: stage.name,
        pct: stage.pct,
        due: summary.perStage[index],
      })),
      withoutPrice: summary.rows.filter((row) => !(row.price > 0)).length,
    };
  }

  /** Agreed developer price per apartment (before VAT) and the tenant's name. */
  async prices(
    ids: string[],
  ): Promise<Record<string, { price: number; customer: string }>> {
    if (ids.length === 0) return {};
    const rows = await this.sequelize.query<{
      id: string;
      price: string | null;
      customer: string | null;
    }>(
      `SELECT p.id, p.developer_agreed_price AS price, c.name AS customer
         FROM projects p LEFT JOIN customers c ON c.id = p.customer_id
        WHERE p.id = ANY($ids::uuid[])`,
      { type: QueryTypes.SELECT, bind: { ids } },
    );

    return Object.fromEntries(
      rows.map((row) => [
        row.id,
        { price: Number(row.price ?? 0), customer: row.customer ?? '' },
      ]),
    );
  }
}
