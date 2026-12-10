import type {
  TQuotationStatus,
  QuotationKindType,
  TQuotationRestorableStatus,
  TQuotationCancellationKind,
} from '../constants/quotation.constant';

import type { SaleTypeType } from '../constants/sale-type.constant';
import type { PaymentTermsType } from '@Constants/payment-terms.constant';
import type { IPaymentStage } from '@Interfaces/payment-configuration.interface';
import type { IQuotationRule } from '@Modules/quotation-rule/interfaces/quotation-rule.interface';

export interface IQuotation {
  id: string;
  date: string;
  brand: string;
  number: string;
  vatRate: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  brands: string[];
  customerId: string;
  issuerName: string;
  createdById: string;
  updatedById: string;
  /** Text printed for the customer before the standard terms. */
  title: string;
  customerNote: string;
  internalNotes: string;
  deletedAt: Date | null;
  remindAt?: Date | null;
  discountPercent: string;
  approvedAt: Date | null;
  orderedAt?: Date | null;
  archivedAt?: Date | null;
  status: TQuotationStatus;
  paymentTermsNote: string;
  kind?: QuotationKindType;
  developerPercent?: string;
  salesAgentId: string | null;
  warningScopeVersion: number;
  approvedById: string | null;
  billingSeenAt?: Date | null;
  billingSeenBy?: string | null;
  acknowledgedWarnings: string[];
  saleType?: SaleTypeType | null;
  fromQuotationId?: string | null;
  billingNotifiedAt?: Date | null;
  paymentSchedule: IPaymentStage[];
  targetPretaxAmount: string | null;
  ruleConfiguration: IQuotationRule[];
  paymentTerms: PaymentTermsType | null;
  rejectionHistory: IQuotationRejection[];
  cancellationHistory: IQuotationCancellation[];
  apartmentOfferType?: 'standard' | 'upgrade' | null;
  cancelledFromStatus: TQuotationRestorableStatus | null;
}

export interface IQuotationRejection {
  reason: string;
  rejectedAt: string;
  rejectedById: string;
  rejectedByName: string;
  resubmittedAt: string | null;
  resubmittedById: string | null;
}

export interface IQuotationCancellation {
  reason: string;
  cancelledAt: string;
  cancelledById: string;
  cancelledByName: string;
  restoredAt: string | null;
  restoredById: string | null;
  restoredByName: string | null;
  kind: TQuotationCancellationKind;
  fromStatus: TQuotationRestorableStatus;
}

export interface IQuotationSalesAgent {
  id: string;
  lastName: string;
  firstName: string;
  employeeNumber: string;
}
