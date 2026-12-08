export enum ActivityEntityType {
  PROJECT = 'project',
  CUSTOMER = 'customer',
  QUOTATION = 'quotation',
  PLAN = 'plan',
  TASK = 'task',
  ESTIMATE = 'estimate',
}

export const ACTIVITY_ENTITY_TYPE_VALUES = Object.values(ActivityEntityType);

export const PROJECT_TIMELINE_MAX_ROWS = 300;

export const ACTIVITY_LOG_MAX_ROWS = 300;
export const ACTIVITY_TEXT_MAX_LENGTH = 500;
