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

export interface ITrackingPlanRow {
  count: number;
  status: string;
}

export interface ITrackingAgentRow {
  won: number;
  sent: number;
  name: string | null;
}

export interface ITrackingMonthRow {
  won: number;
  sent: number;
  /** YYYY-MM of the quotation's creation date, Israel time. */
  month: string;
}

export interface ITrackingReasonRow {
  count: number;
  reason: string;
}

export interface ITrackingPriceChange {
  at: string;
  summary: string;
  undone: boolean;
  by: string | null;
}

export interface ITracking {
  tasks: ITrackingTaskRow[];
  plans: ITrackingPlanRow[];
  agents: ITrackingAgentRow[];
  months: ITrackingMonthRow[];
  quotations: ITrackingQuotationRow[];
  cancelReasons: ITrackingReasonRow[];
  priceChanges: ITrackingPriceChange[];
}
