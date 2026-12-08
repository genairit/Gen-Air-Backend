export type FollowUpKindType = 'stale_draft' | 'awaiting_customer';

export interface IFollowUpNotice {
  /** Last edit for a draft, send time for a quote waiting on the customer. */
  since: string;
  number: string;
  quotationId: string;
  kind: FollowUpKindType;
  customerName: string | null;
  /** The delivered revision, set only for quotes waiting on the customer. */
  sourceVersion: number | null;
}

export interface IFollowUps {
  quotations: IFollowUpNotice[];
}
