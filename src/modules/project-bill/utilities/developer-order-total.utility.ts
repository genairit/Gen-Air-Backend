import { sumAmounts } from './money.utility';
import type { IProjectDeveloperOrder } from '../interfaces/project-developer-order.interface';

export const sumDeveloperOrders = (
  orders: Pick<IProjectDeveloperOrder, 'amount'>[],
): number | null => {
  if (orders.length === 0) {
    return null;
  }

  return sumAmounts(orders.map((order) => order.amount));
};
