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

/** A task of mine that waits for somebody's answer and whose follow-up date has come. */
export interface ITaskFollowUpNotice {
  title: string;
  /** Last day it was due for a nudge. */
  since: string;
  taskId: string;
  waitingFor: string | null;
  projectName: string | null;
}

/** A plan of mine that is still with us (not sent to the client, not in execution) and waited long enough. */
export interface IPlanFollowUpNotice {
  /** Last plan event (or the reminder date once postponed). */
  since: string;
  status: string;
  planId: string;
  projectId: string;
  projectName: string;
}

export interface IFollowUps {
  /** All my quotations still in draft (prototype tile "הצעות שמחכות לי"), however recent. */
  openDrafts: number;
  plans: IPlanFollowUpNotice[];
  tasks: ITaskFollowUpNotice[];
  quotations: IFollowUpNotice[];
}
