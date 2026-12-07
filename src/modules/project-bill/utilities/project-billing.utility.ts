import type {
  IProjectBill,
  IProjectBillingSummary,
} from '../interfaces/project-bill.interface';

import { sumAmounts } from './money.utility';

export const summarizeBilling = (
  bills: IProjectBill[],
  orderTotal: number | null,
): IProjectBillingSummary => {
  const paid = sumAmounts(bills.map((bill) => bill.paidAmount));
  const submitted = sumAmounts(bills.map((bill) => bill.submittedAmount));

  return {
    paid,
    submitted,
    orderTotal,
    balance: orderTotal === null ? null : orderTotal - paid,
  };
};
