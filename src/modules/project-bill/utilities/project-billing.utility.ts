import type {
  IProjectBill,
  IProjectBillingSummary,
} from '../interfaces/project-bill.interface';

import { toDueNow } from './project-milestone.utility';
import { sumAmounts, subtractAmounts } from './money.utility';
import type { IProjectMilestoneView } from '../interfaces/project-payment-milestone.interface';

export const summarizeBilling = (
  bills: IProjectBill[],
  orderTotal: number | null,
  milestones: IProjectMilestoneView[],
): IProjectBillingSummary => {
  const paid = sumAmounts(bills.map((bill) => bill.paidAmount));
  const submitted = sumAmounts(bills.map((bill) => bill.submittedAmount));
  const balance =
    orderTotal === null
      ? null
      : Math.max(0, subtractAmounts(orderTotal, String(paid)));

  return {
    paid,
    balance,
    submitted,
    orderTotal,
    dueNow: toDueNow(milestones, Math.max(submitted, paid)),
  };
};
