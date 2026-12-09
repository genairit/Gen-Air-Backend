import { MONEY_AMOUNT_PATTERN } from '@Constants/money.constant';

export const APARTMENT_OWNERSHIP = {
  LANDOWNER: 'landowner',
  BUYER: 'buyer',
  RENTER: 'renter',
} as const;

export type ApartmentOwnershipType =
  (typeof APARTMENT_OWNERSHIP)[keyof typeof APARTMENT_OWNERSHIP];

export const APARTMENT_OWNERSHIP_VALUES = Object.values(APARTMENT_OWNERSHIP);

export const APARTMENT_OWNERSHIP_OPTIONS = [
  { value: APARTMENT_OWNERSHIP.LANDOWNER, label: 'בעל קרקע בתמ״א' },
  { value: APARTMENT_OWNERSHIP.BUYER, label: 'רוכש' },
  { value: APARTMENT_OWNERSHIP.RENTER, label: 'השכרה' },
] as const;

export const APARTMENT_COMMERCIAL = {
  CREDIT_PATTERN: /^\d+(?:\.\d{1,2})?$/,
  CREDIT_MAX_LENGTH: 1000,
  CURRENCY: 'ILS',
  BUILDING_MAX_LENGTH: 10,
  UNIT_STATUS_MAX_LENGTH: 60,
  TAMA_LIST_MAX_LENGTH: 500,
} as const;

export const DEVELOPER_ORDER = {
  AMOUNT_PATTERN: MONEY_AMOUNT_PATTERN,
  AMOUNT_MAX_LENGTH: APARTMENT_COMMERCIAL.CREDIT_MAX_LENGTH,
  PROFIT_PCT_PATTERN: /^(?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/,
  TERMS_MAX_LENGTH: 500,
  TENANT_SHEET_URL_MAX_LENGTH: 2000,
} as const;
