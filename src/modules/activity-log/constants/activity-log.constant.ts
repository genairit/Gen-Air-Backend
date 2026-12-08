import { PERMISSIONS } from '@Constants/authorization.constant';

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

/** Entities that carry their own log page, with the table that proves they exist and who may read / write. */
export const ENTITY_LOG_RULES = {
  [ActivityEntityType.CUSTOMER]: {
    table: 'customers',
    read: PERMISSIONS.CUSTOMERS_READ,
    write: PERMISSIONS.CUSTOMERS_UPDATE,
  },
  [ActivityEntityType.QUOTATION]: {
    table: 'quotations',
    read: PERMISSIONS.QUOTATIONS_READ,
    write: PERMISSIONS.QUOTATIONS_UPDATE,
  },
  [ActivityEntityType.TASK]: {
    table: 'tasks',
    read: PERMISSIONS.TASKS_READ,
    write: PERMISSIONS.TASKS_UPDATE,
  },
} as const;

export type TEntityLogType = keyof typeof ENTITY_LOG_RULES;

export const ENTITY_LOG_TYPES = Object.keys(
  ENTITY_LOG_RULES,
) as TEntityLogType[];
