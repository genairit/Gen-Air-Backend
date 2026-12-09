export const BOQ_SCOPES = [
  'ac',
  'acvent',
  'install',
  'smoke',
  'smokeonly',
  'heat',
  'prep',
] as const;

export const BOQ_SMOKE_KINDS = [
  'raam',
  'fan',
  'fanr',
  'offer',
  'pipe',
  'lg',
  'hisense',
  'acp',
  'fixed',
] as const;

export const BOQ_LIMITS = {
  TYPES: 300,
  LINES_PER_TYPE: 60,
  SMOKE_ROWS: 200,
  PRICE_ITEMS: 1000,
  PROJECT_PRICES: 1000,
  NAME_LENGTH: 200,
  FLOOR_LENGTH: 20,
  CODE_LENGTH: 40,
  TEXT_LENGTH: 400,
} as const;

export const BOQ_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
