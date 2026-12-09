import {
  SALE_TYPE_PAYMENT,
  SALE_CANCEL_CLAUSE,
} from '../constants/sale-type-payment.constant';

import { SALE_TYPES, type SaleTypeType } from '../constants/sale-type.constant';

const CONTRACTOR_KIND = 'contractor';

/**
 * Sale type a new quote starts with (prototype `clientSale` / create defaults): what the customer was last
 * quoted with, else contractor for a contractor, building for a building / apartment project, else private.
 */
export const defaultSaleType = (context: {
  lastSaleType: string | null;
  customerSaleType?: string | null;
  clientKind: string | null;
  isBuildingProject: boolean;
}): SaleTypeType => {
  const known = Object.values(SALE_TYPES).find(
    (type) => type === (context.customerSaleType ?? context.lastSaleType),
  );
  if (known) {
    return known;
  }
  if (context.clientKind === CONTRACTOR_KIND) {
    return SALE_TYPES.CONTRACTOR;
  }

  return context.isBuildingProject ? SALE_TYPES.BUILDING : SALE_TYPES.PRIVATE;
};

/** The printed payment lines of a sale type: its paragraph, one line per row, plus the cancellation clause when it has one. */
export const salePaymentLines = (saleType: SaleTypeType | null): string[] => {
  if (!saleType) {
    return [];
  }
  const { pay, cancel } = SALE_TYPE_PAYMENT[saleType];
  const lines = pay.split('\n').filter((line) => line.trim() !== '');

  return lines.length > 0 && cancel ? [...lines, SALE_CANCEL_CLAUSE] : lines;
};
