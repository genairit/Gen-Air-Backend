export interface ITrackingTaskRow {
  open: number;
  urgent: number;
  taskType: string;
  assigneeId: string | null;
  assigneeName: string | null;
}

export interface ITrackingQuotationRow {
  count: number;
  status: string;
}

export interface ITracking {
  tasks: ITrackingTaskRow[];
  quotations: ITrackingQuotationRow[];
}
