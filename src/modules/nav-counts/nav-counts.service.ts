import {
  QUOTATION_STATUS,
  CATALOGUE_STATUS,
} from '@Modules/quotation/constants/quotation.constant';

import { Op, QueryTypes } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { INavCounts } from './nav-counts.interface';
import { Task } from '@Modules/task/entities/task.entity';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { Project } from '@Modules/project/entities/project.entity';
import { Customer } from '@Modules/customer/entities/customer.entity';
import { Quotation } from '@Modules/quotation/entities/quotation.entity';
import { TASK_STATUSES } from '@Modules/task/constants/task-status.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { CatalogueItem } from '@Modules/catalogue-item/entities/catalogue-item.entity';
import { CustomerContact } from '@Modules/customer-contact/entities/customer-contact.entity';

type TCounter = () => Promise<number>;

@Injectable()
export class NavCountsService {
  async getCounts(user: IAuthorizedUser): Promise<INavCounts> {
    const counters: Record<
      keyof INavCounts,
      { permission: string; count: TCounter }
    > = {
      tasks: {
        permission: PERMISSIONS.TASKS_READ,
        count: () =>
          Task.count({
            where: {
              assigneeId: user.id,
              status: { [Op.ne]: TASK_STATUSES.COMPLETED },
            },
          }),
      },
      quotations: {
        permission: PERMISSIONS.QUOTATIONS_READ,
        count: () =>
          Quotation.count({
            where: {
              archivedAt: null,
              status: {
                [Op.in]: [
                  QUOTATION_STATUS.DRAFT,
                  QUOTATION_STATUS.REVIEW,
                  QUOTATION_STATUS.APPROVED,
                ],
              },
            },
          }),
      },
      projects: {
        permission: PERMISSIONS.PROJECTS_READ,
        count: () =>
          Project.count({
            where: { parentProjectId: null, archivedAt: null },
          }),
      },
      customers: {
        permission: PERMISSIONS.CUSTOMERS_READ,
        count: () => Customer.count(),
      },
      contacts: {
        permission: PERMISSIONS.CUSTOMERS_READ,
        count: () => CustomerContact.count(),
      },
      plans: {
        permission: PERMISSIONS.EXECUTION_PLANS_READ,
        count: async () => {
          const rows = await Project.sequelize?.query<{ open: number }>(
            `SELECT COUNT(*)::int AS open FROM (
               SELECT DISTINCT ON (d.project_id) d.status
                 FROM engineering_drawings d
                 JOIN projects p ON p.id = d.project_id AND p.deleted_at IS NULL
                ORDER BY d.project_id, d.version DESC
             ) latest WHERE latest.status <> 'executing'`,
            { type: QueryTypes.SELECT },
          );

          return rows?.[0]?.open ?? 0;
        },
      },
      catalogue: {
        permission: PERMISSIONS.QUOTATIONS_READ,
        count: () =>
          CatalogueItem.count({ where: { status: CATALOGUE_STATUS.ACTIVE } }),
      },
    };

    const entries = await Promise.all(
      Object.entries(counters).map(
        async ([key, { permission, count }]) =>
          [
            key,
            (user.permissions as string[]).includes(permission)
              ? await count()
              : null,
          ] as const,
      ),
    );

    return Object.fromEntries(entries) as unknown as INavCounts;
  }
}
