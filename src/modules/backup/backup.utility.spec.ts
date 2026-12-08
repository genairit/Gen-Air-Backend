import { BACKUP_SHEETS } from './backup.constant';
import { buildBackupWorkbook } from './backup.utility';

describe('buildBackupWorkbook', () => {
  it('writes one sheet per entity with headers and rows', () => {
    const data = BACKUP_SHEETS.map(() => []) as Record<string, unknown>[][];
    data[0] = [{ name: 'דוד', tax_id: '123', created_at: new Date(0) }];
    const book = buildBackupWorkbook(BACKUP_SHEETS, data);

    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(
      BACKUP_SHEETS.map((sheet) => sheet.name),
    );
    const customers = book.getWorksheet('לקוחות');
    expect(customers?.getRow(1).getCell(1).value).toBe('שם');
    expect(customers?.getRow(2).getCell(1).value).toBe('דוד');
    expect(customers?.rowCount).toBe(2);
  });

  it('stringifies objects and keeps nulls empty', () => {
    const data = BACKUP_SHEETS.map(() => []) as Record<string, unknown>[][];
    data[1] = [{ name: { a: 1 }, phone: null }];
    const book = buildBackupWorkbook(BACKUP_SHEETS, data);

    expect(book.getWorksheet('אנשי קשר')?.getRow(2).getCell(2).value).toBe(
      '{"a":1}',
    );
  });
});
