import { Workbook } from 'exceljs';
import type { IBackupSheet } from './backup.constant';

export type TBackupRows = Record<string, unknown>[];

const cell = (value: unknown): string | number | boolean | Date | null => {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value;
  }
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  return JSON.stringify(value);
};

/** One right-to-left sheet per entity, header row bold and frozen. */
export const buildBackupWorkbook = (
  sheets: IBackupSheet[],
  data: TBackupRows[],
): Workbook => {
  const book = new Workbook();
  sheets.forEach((sheet, index) => {
    const worksheet = book.addWorksheet(sheet.name, {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }],
    });
    worksheet.columns = sheet.columns;
    worksheet.getRow(1).font = { bold: true };
    for (const row of data[index] ?? []) {
      worksheet.addRow(
        Object.fromEntries(
          sheet.columns.map(({ key }) => [key, cell(row[key])]),
        ),
      );
    }
  });

  return book;
};
