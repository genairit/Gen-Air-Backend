import { summarizeBilling } from './project-billing.utility';
import { toMilestoneViews } from './project-milestone.utility';
import { sumDeveloperOrders } from './developer-order-total.utility';
import type { IProjectBill } from '../interfaces/project-bill.interface';
import type { IProjectFinanceRow } from '../interfaces/project-finance.interface';
import type { IProjectMilestone } from '../interfaces/project-payment-milestone.interface';

interface IFinanceBuilding {
  id: string;
  name: string;
  phase: string | null;
  stage?: string | null;
  handler?: string | null;
  followUpOn?: string | null;
  customerName: string | null;
}

interface IFinanceRows {
  bills: IProjectBill[];
  milestones: IProjectMilestone[];
  orders: { projectId: string; amount: string }[];
}

const groupBy = <T extends { projectId: string }>(items: T[]) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    groups.set(item.projectId, [...(groups.get(item.projectId) ?? []), item]);
  }

  return groups;
};

/** One row per building that has a developer order or a bill, with the same summary as the project's collection tab. */
export const toProjectFinanceRows = (
  buildings: IFinanceBuilding[],
  { bills, orders, milestones }: IFinanceRows,
): IProjectFinanceRow[] => {
  const billsBy = groupBy(bills);
  const ordersBy = groupBy(orders);
  const milestonesBy = groupBy(milestones);

  return buildings.flatMap((building) => {
    const projectBills = billsBy.get(building.id) ?? [];
    const projectOrders = ordersBy.get(building.id) ?? [];
    if (projectBills.length === 0 && projectOrders.length === 0) {
      return [];
    }
    const orderTotal = sumDeveloperOrders(projectOrders);
    const views = toMilestoneViews(
      [...(milestonesBy.get(building.id) ?? [])].sort(
        (a, b) => a.position - b.position,
      ),
      orderTotal,
    );
    const summary = summarizeBilling(projectBills, orderTotal, views);

    return {
      projectId: building.id,
      projectName: building.name,
      customerName: building.customerName,
      phase: building.phase,
      stage: building.stage ?? null,
      handler: building.handler ?? null,
      followUpOn: building.followUpOn ?? null,
      ...summary,
    };
  });
};
