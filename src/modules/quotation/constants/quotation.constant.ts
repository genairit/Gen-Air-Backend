import {
  USER_ROLES,
  ENGINEERING_USER_ROLES,
} from '@Constants/user-role.constant';

import Decimal from 'decimal.js';

export const QUOTATION_AGENT_ELIGIBLE_ROLES = [
  ...ENGINEERING_USER_ROLES,
  USER_ROLES.SYSTEM_ADMIN,
] as const;

export const QUOTATION_STATUS = {
  DRAFT: 'draft',
  REVIEW: 'review',
  APPROVED: 'approved',
  CANCELLED: 'cancelled',
} as const;
export const QUOTATION_CANCELLATION_KIND = {
  MANUAL: 'manual',
  MOVED_TO_ORDER: 'moved_to_order',
} as const;
export const QUOTATION_KIND = { QUOTE: 'quote', ORDER: 'order' } as const;
export type QuotationKindType =
  (typeof QUOTATION_KIND)[keyof typeof QUOTATION_KIND];
export const ORDER_CANCEL_REASON = 'עבר להזמנה';
export const WARNING_SCOPE_VERSION = { LEGACY: 1, PER_SYSTEM: 2 } as const;
export const SYSTEM_TYPE = {
  VRF: 'VRF',
  MULTI: 'MULTI',
  SINGLE: 'SINGLE',
  GENERAL: 'GEN',
} as const;
export const EQUIPMENT_ROLE = {
  INDOOR: 'indoor',
  OUTDOOR: 'outdoor',
  UNIT: 'unit',
  CONTROL: 'control',
  CENTRAL: 'central',
  HEADER: 'header',
  PIPE: 'pipe',
  OTHER: 'other',
} as const;
export const CATALOGUE_STATUS = {
  ACTIVE: 'active',
  ARCHIVED: 'archived',
  NO_SELL: 'nosell',
  CONFLICT: 'conflict',
} as const;
export const CONTROL_KIND = {
  REMOTE: 'remote',
  THERMOSTAT: 'thermostat',
} as const;
export const CATALOGUE_PREFERENCE = {
  USED: 'used',
  LESS: 'less',
  NEUTRAL: '',
} as const;
export const QUOTATION_STATUSES = Object.values(QUOTATION_STATUS);
export const QUOTATION_BRANDS = [
  'אלקטרה',
  'תדיראן',
  'טורנדו',
  'סמסונג',
  'LG',
  'דייקין',
  'מיצובישי אלקטריק',
  'מיצובישי HEAVY',
  'טושיבה',
  'הייסנס',
  'אמקור',
  'אוקס',
  'אופיט',
  "פוג'יסטו",
] as const;
export type TQuotationStatus =
  (typeof QUOTATION_STATUS)[keyof typeof QUOTATION_STATUS];
export type TQuotationRestorableStatus = Exclude<
  TQuotationStatus,
  typeof QUOTATION_STATUS.CANCELLED
>;
export type TQuotationCancellationKind =
  (typeof QUOTATION_CANCELLATION_KIND)[keyof typeof QUOTATION_CANCELLATION_KIND];
export const SYSTEM_TYPES = Object.values(SYSTEM_TYPE);
export type TSystemType = (typeof SYSTEM_TYPE)[keyof typeof SYSTEM_TYPE];
export const EQUIPMENT_ROLES = Object.values(EQUIPMENT_ROLE);
export const CATALOGUE_STATUSES = Object.values(CATALOGUE_STATUS);
export const MAX_SECTIONS = 50;
export const MAX_ITEMS_PER_SECTION = 200;
export const MAX_QUOTATION_CANCELLATION_REASON_LENGTH = 1000;
export const DEFAULT_VAT_RATE = '18';
export const QUOTATION_DECIMAL = Decimal.clone({
  precision: 50,
  rounding: Decimal.ROUND_HALF_UP,
});

/** Catalogue number of the developer-credit item; the only item whose quoted price may be negative. */
export const CREDIT_SKU = 'REFUND';
