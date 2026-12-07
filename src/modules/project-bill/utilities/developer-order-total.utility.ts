import type {
  IAgreedPricesRow,
  IAgreedPricesSummary,
  IProjectDeveloperOrder,
  IBuildingDeveloperDetails,
} from '../interfaces/project-developer-order.interface';

import { sumAmounts, toCents } from './money.utility';
import type { IProject } from '@Modules/project/interfaces/project.interface';

export const sumDeveloperOrders = (
  orders: Pick<IProjectDeveloperOrder, 'amount'>[],
): number | null => {
  if (orders.length === 0) {
    return null;
  }

  return sumAmounts(orders.map((order) => order.amount));
};

export const summarizeAgreedPrices = (
  row: IAgreedPricesRow,
  orderTotal: number | null,
): IAgreedPricesSummary => {
  const sum = sumAmounts([row.sum]);
  const difference =
    orderTotal === null
      ? null
      : (toCents(String(orderTotal)) - toCents(row.sum)) / 100;

  return { ...row, sum, difference };
};

export const toBuildingDeveloperDetails = (
  building: Pick<
    IProject,
    | 'tenantSheetUrl'
    | 'developerProfitPct'
    | 'developerPaymentTerms'
    | 'developerRetentionTerms'
    | 'developerInsuranceTerms'
  >,
): IBuildingDeveloperDetails => ({
  tenantSheetUrl: building.tenantSheetUrl,
  profitPct: building.developerProfitPct,
  paymentTerms: building.developerPaymentTerms,
  retentionTerms: building.developerRetentionTerms,
  insuranceTerms: building.developerInsuranceTerms,
});
