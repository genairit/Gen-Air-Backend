export const ENGINEERING_REFERENCE_KEYS = {
  PIPE_LIMITS: 'pipeLimits',
  CONNECTION_TABLES: 'connectionTables',
  TAMA_PRICES: 'tamaPriceList',
  DRILLING_PRICES: 'drillingPrices',
  REPAIR_PRICES: 'repairPrices',
  HEATING_TEMPLATE: 'heatingTemplate',
} as const;

export type TEngineeringReferenceKey =
  (typeof ENGINEERING_REFERENCE_KEYS)[keyof typeof ENGINEERING_REFERENCE_KEYS];

export const ENGINEERING_REFERENCE_KEY_VALUES: readonly string[] =
  Object.values(ENGINEERING_REFERENCE_KEYS);

export const ENGINEERING_REFERENCE_MAX_BYTES = 200_000;
