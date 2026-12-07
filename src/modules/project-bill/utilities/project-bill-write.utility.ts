import { CreateProjectBillDto } from '../dto/project-bill.dto';
import { PROJECT_BILL_STATUS } from '../constants/project-bill.constant';
import type { TProjectBillWrite } from '../interfaces/project-bill.interface';

export const toProjectBillWrite = (
  projectId: string,
  input: CreateProjectBillDto,
): TProjectBillWrite => ({
  projectId,
  details: input.details,
  notes: input.notes ?? null,
  paidAt: input.paidAt ?? null,
  dealNo: input.dealNo ?? null,
  receiptNo: input.receiptNo ?? null,
  billDate: input.billDate ?? null,
  approvedAt: input.approvedAt ?? null,
  paidAmount: input.paidAmount ?? null,
  taxInvoiceNo: input.taxInvoiceNo ?? null,
  submittedAmount: input.submittedAmount ?? null,
  status: input.status ?? PROJECT_BILL_STATUS.PENDING_APPROVAL,
});
