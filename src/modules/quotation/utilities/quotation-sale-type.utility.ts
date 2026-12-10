import {
  SALE_TYPE_PAYMENT,
  SALE_CANCEL_CLAUSE,
} from '../constants/sale-type-payment.constant';

import { PAYMENT_TERMS } from '@Constants/payment-terms.constant';
import { SALE_TYPES, type SaleTypeType } from '../constants/sale-type.constant';

const CONTRACTOR_KIND = 'contractor';

/**
 * The sale type the customer's old payment terms stand for, so customers that were never quoted with a sale type
 * still start from the matching one (full payment up front → private, 30-60-10 / net 60 → contractor, 10-60-30
 * installments → large, twelve prepaid checks → institution). "other" has no sale type.
 */
export const SALE_TYPE_BY_PAYMENT_TERMS: Record<string, SaleTypeType> = {
  [PAYMENT_TERMS.PREPAID]: SALE_TYPES.PRIVATE,
  [PAYMENT_TERMS.MILESTONES_NET_60]: SALE_TYPES.CONTRACTOR,
  [PAYMENT_TERMS.INSTALLMENTS_10_60_30]: SALE_TYPES.LARGE,
  [PAYMENT_TERMS.TWELVE_PREPAID_CHECKS]: SALE_TYPES.INSTITUTION,
};

/**
 * Sale type a new quote starts with (prototype `clientSale` / create defaults): what the customer was last
 * quoted with, else contractor for a contractor, building for a building / apartment project, else private.
 */
export const defaultSaleType = (context: {
  lastSaleType: string | null;
  customerSaleType?: string | null;
  customerPaymentTerms?: string | null;
  clientKind: string | null;
  isBuildingProject: boolean;
}): SaleTypeType => {
  const known = Object.values(SALE_TYPES).find(
    (type) => type === (context.customerSaleType ?? context.lastSaleType),
  );
  if (known) {
    return known;
  }
  const mapped = SALE_TYPE_BY_PAYMENT_TERMS[context.customerPaymentTerms ?? ''];
  if (mapped) {
    return mapped;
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
