export const STOCK_IMPORT = {
  SHEET: 'מלאי',
  MIME_TYPE:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  TEMPLATE_FILENAME: 'stock-import-template.xlsx',
  MAX_FILE_BYTES: 5 * 1024 * 1024,
  MAX_ROWS: 5000,
  MAX_CELL_CHARACTERS: 1000,
  HEADERS: ['מק״ט', 'תיאור', 'כמות', 'יחידה', 'מיקום', 'הערות'],
  LIMITS: {
    CODE: 200,
    DESCRIPTION: 1000,
    UNIT: 40,
    LOCATION: 200,
    NOTES: 1000,
  },
} as const;

export const STOCK_IMPORT_STATUS = {
  NEW: 'new',
  UPDATE: 'update',
  ERROR: 'error',
} as const;
