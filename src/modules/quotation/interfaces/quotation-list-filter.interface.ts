import type { TQuotationStatus } from '../constants/quotation.constant';

export interface IQuotationListFilter {
  search?: string;
  batchSize?: number;
  archived?: boolean;
  /** Sent to the customer 3+ days ago and still unanswered. */
  followUp?: boolean;
  projectId: string | null;
  status?: TQuotationStatus;
  mineUserId?: string | null;
}
