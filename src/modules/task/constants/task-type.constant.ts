import { FIELD_LENGTHS } from '@Constants/field-length.constant';

export const TASK_TYPES = {
  QUOTATION: 'quotation',
  PLANNING: 'planning',
  GENERAL: 'general',
  ORDER: 'order',
  BOQ: 'boq',
  BILLING: 'billing',
} as const;

export type TaskType = (typeof TASK_TYPES)[keyof typeof TASK_TYPES];

export const TASK_TYPE_VALUES = Object.values(TASK_TYPES);
export const PROTECTED_TASK_TYPES = [
  TASK_TYPES.QUOTATION,
  TASK_TYPES.PLANNING,
] as const;
/** Types a case slot can be started for (the prototype's slots, without billing which is per payment stage). */
export const SLOT_TASK_TYPES = [
  TASK_TYPES.QUOTATION,
  TASK_TYPES.PLANNING,
  TASK_TYPES.GENERAL,
  TASK_TYPES.ORDER,
  TASK_TYPES.BOQ,
  TASK_TYPES.BILLING,
] as const;
export type ProtectedTaskType = (typeof PROTECTED_TASK_TYPES)[number];

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  quotation: 'הצעת מחיר הזמנה',
  planning: 'תכנית',
  general: 'כללי',
  order: 'הזמנה',
  boq: 'כתב כמויות',
  billing: 'גבייה',
};

export const PROJECT_TASK_TITLE_SEPARATOR = ' — ';
export const TASK_STORED_TITLE_LENGTH = Math.max(
  FIELD_LENGTHS.TASK_TITLE,
  FIELD_LENGTHS.PROJECT_NAME +
    PROJECT_TASK_TITLE_SEPARATOR.length +
    Math.max(
      ...PROTECTED_TASK_TYPES.map((type) => TASK_TYPE_LABELS[type].length),
    ),
);
