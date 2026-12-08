import type {
  IAgreedPricesRow,
  IAgreedPricesSummary,
  IProjectDeveloperOrder,
  IBuildingDeveloperDetails,
} from '../interfaces/project-developer-order.interface';

import { sumAmounts, subtractAmounts } from './money.utility';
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

  if (orderTotal === null) {
    return { ...row, sum, difference: null };
  }

  return { ...row, sum, difference: subtractAmounts(orderTotal, row.sum) };
};

export const toBuildingDeveloperDetails = (
  building: Pick<
    IProject,
    | 'tenantSheetUrl'
    | 'tamaApartments'
    | 'developerProfitPct'
    | 'developerPaymentTerms'
    | 'developerRetentionTerms'
    | 'developerInsuranceTerms'
  >,
): IBuildingDeveloperDetails => ({
  tenantSheetUrl: building.tenantSheetUrl,
  tamaApartments: building.tamaApartments,
  profitPct: building.developerProfitPct,
  paymentTerms: building.developerPaymentTerms,
  retentionTerms: building.developerRetentionTerms,
  insuranceTerms: building.developerInsuranceTerms,
});
