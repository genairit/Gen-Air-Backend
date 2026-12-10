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
  stage: string | null;
  handler: string | null;
  followUpOn: string | null;
}

export interface IFinanceMonth {
  month: string;
  submitted: number;
  collected: number;
}
