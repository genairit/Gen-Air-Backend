import { MONEY_AMOUNT_PATTERN } from '@Constants/money.constant';

export const PROJECT_BILL_STATUS = {
  PENDING_APPROVAL: 'ממתין לאישור',
  APPROVED: 'אושר',
  PAID: 'שולם',
} as const;

export type ProjectBillStatusType =
  (typeof PROJECT_BILL_STATUS)[keyof typeof PROJECT_BILL_STATUS];

export const PROJECT_BILL_STATUS_VALUES = Object.values(PROJECT_BILL_STATUS);

export const PROJECT_BILL = {
  AMOUNT_PATTERN: MONEY_AMOUNT_PATTERN,
  DETAILS_MAX_LENGTH: 300,
  STATUS_MAX_LENGTH: 60,
  REFERENCE_MAX_LENGTH: 60,
  NOTES_MAX_LENGTH: 1000,
} as const;
