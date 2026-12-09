import type { TQuotationStatus } from '../constants/quotation.constant';

export interface IQuotationListFilter {
  search?: string;
  batchSize?: number;
  archived?: boolean;
  projectId: string | null;
  status?: TQuotationStatus;
  mineUserId?: string | null;
}
