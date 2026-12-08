export interface IProjectFinanceRow {
  paid: number;
  projectId: string;
  submitted: number;
  projectName: string;
  phase: string | null;
  dueNow: number | null;
  balance: number | null;
  orderTotal: number | null;
  customerName: string | null;
}
