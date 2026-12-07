export const TASK_STATUSES = {
  WAITING_FOR_RESPONSE: 'waiting_for_response',
  TO_DO: 'to_do',
  IN_PROGRESS: 'in_progress',
  SENT_FOR_APPROVAL: 'sent_for_approval',
  COMPLETED: 'completed',
} as const;
export type TaskStatusType = (typeof TASK_STATUSES)[keyof typeof TASK_STATUSES];
export const TASK_STATUS_VALUES = Object.values(TASK_STATUSES);

export const EMPTY_TASK_STATUS_COUNTS: Record<TaskStatusType, number> = {
  [TASK_STATUSES.WAITING_FOR_RESPONSE]: 0,
  [TASK_STATUSES.TO_DO]: 0,
  [TASK_STATUSES.IN_PROGRESS]: 0,
  [TASK_STATUSES.SENT_FOR_APPROVAL]: 0,
  [TASK_STATUSES.COMPLETED]: 0,
};
