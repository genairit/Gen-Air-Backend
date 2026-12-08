export const BUILDING_IMPORT = {
  SHEET: 'בניינים',
  MIME_TYPE:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  TEMPLATE_FILENAME: 'building-import-template.xlsx',
  MAX_FILE_BYTES: 5 * 1024 * 1024,
  MAX_ROWS: 200,
  MAX_CELL_CHARACTERS: 500,
  HEADERS: [
    'שם הבניין',
    'סוג פרויקט',
    'שם הלקוח / היזם',
    'ח.פ.',
    'כתובת',
    'הערות',
  ],
  COLUMNS: {
    NAME: 0,
    KIND: 1,
    CUSTOMER: 2,
    COMPANY_NUMBER: 3,
    ADDRESS: 4,
    NOTES: 5,
  },
} as const;

export const BUILDING_IMPORT_STATUS = {
  READY: 'ready',
  CREATED: 'created',
  ERROR: 'error',
} as const;

export type BuildingImportStatusType =
  (typeof BUILDING_IMPORT_STATUS)[keyof typeof BUILDING_IMPORT_STATUS];
