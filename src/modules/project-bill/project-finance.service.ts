import type {
  IFinanceMonth,
  IProjectFinanceRow,
} from './interfaces/project-finance.interface';

import { Injectable } from '@nestjs/common';
import { ProjectBill } from './entities/project-bill.entity';
import { Project } from '@Modules/project/entities/project.entity';
import { Customer } from '@Modules/customer/entities/customer.entity';
import { toProjectFinanceRows } from './utilities/project-finance.utility';
import { toFinanceMonths } from './utilities/project-finance-monthly.utility';
import { ProjectDeveloperOrder } from './entities/project-developer-order.entity';
import { ProjectPaymentMilestone } from './entities/project-payment-milestone.entity';

@Injectable()
export class ProjectFinanceService {
  async list(): Promise<IProjectFinanceRow[]> {
    const [buildings, bills, orders, milestones] = await Promise.all([
      Project.findAll({
        where: { parentProjectId: null },
        attributes: ['id', 'name', 'phase', 'customerName'],
        include: [{ model: Customer, attributes: ['name'], paranoid: false }],
      }),
      ProjectBill.findAll(),
      ProjectDeveloperOrder.findAll(),
      ProjectPaymentMilestone.findAll(),
    ]);
    const rows = toProjectFinanceRows(
      buildings.map((building) => ({
        id: building.id,
        name: building.name,
        phase: building.phase,
        customerName: building.customerName ?? building.customer?.name ?? null,
      })),
      {
        bills: bills.map((bill) => bill.get({ plain: true })),
        orders: orders.map((order) => order.get({ plain: true })),
        milestones: milestones.map((item) => item.get({ plain: true })),
      },
    );

    return rows.sort(
      (a, b) =>
        (b.dueNow ?? 0) - (a.dueNow ?? 0) ||
        (b.balance ?? 0) - (a.balance ?? 0),
    );
  }

  async monthly(now = new Date()): Promise<IFinanceMonth[]> {
    const bills = await ProjectBill.findAll();

    return toFinanceMonths(
      bills.map((bill) => bill.get({ plain: true })),
      now,
    );
  }
}
