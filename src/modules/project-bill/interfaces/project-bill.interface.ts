import type { ProjectBillStatusType } from '../constants/project-bill.constant';
import type { IProjectMilestoneView } from './project-payment-milestone.interface';

export interface IProjectBill {
  id: string;
  details: string;
  createdAt: Date;
  updatedAt: Date;
  projectId: string;
  notes: string | null;
  paidAt: string | null;
  dealNo: string | null;
  billDate: string | null;
  receiptNo: string | null;
  paidAmount: string | null;
  approvedAt: string | null;
  taxInvoiceNo: string | null;
  status: ProjectBillStatusType;
  submittedAmount: string | null;
}

export type TProjectBillWrite = Omit<
  IProjectBill,
  'id' | 'createdAt' | 'updatedAt'
>;

export interface IProjectBillingSummary {
  paid: number;
  submitted: number;
  dueNow: number | null;
  balance: number | null;
  orderTotal: number | null;
}

export interface IProjectBillingRead {
  bills: IProjectBill[];
  summary: IProjectBillingSummary;
  milestones: IProjectMilestoneView[];
}
