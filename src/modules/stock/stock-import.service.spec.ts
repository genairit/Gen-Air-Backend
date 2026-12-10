import { Workbook } from 'exceljs';
import { StockItem } from './entities/stock-item.entity';
import { StockImportService } from './stock-import.service';
import { STOCK_IMPORT } from './constants/stock-import.constant';
import type { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const workbookFile = async (rows: string[][]): Promise<Express.Multer.File> => {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(STOCK_IMPORT.SHEET);
  sheet.addRow([...STOCK_IMPORT.HEADERS]);
  rows.forEach((row) => sheet.addRow(row));
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

  return { buffer, originalname: 'stock.xlsx' } as Express.Multer.File;
};

const build = (existingCodes: string[]) => {
  jest
    .spyOn(StockItem, 'findAll')
    .mockResolvedValue(existingCodes.map((code) => ({ code })) as never);
  const bulkCreate = jest.spyOn(StockItem, 'bulkCreate').mockResolvedValue([]);
  const destroy = jest.spyOn(StockItem, 'destroy').mockResolvedValue(0);
  const transactions = {
    run: (work: (transaction: unknown) => Promise<unknown>) => work({}),
  } as unknown as DatabaseTransactionService;

  return { bulkCreate, destroy, service: new StockImportService(transactions) };
};

describe('StockImportService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('previews new and existing rows without writing', async () => {
    const { service, bulkCreate } = build(['A1']);
    const file = await workbookFile([
      ['A1', 'צינור', '5', 'יח׳', 'מדף 1', ''],
      ['B2', 'כבל', '1,5', 'מ׳', '', 'חדש'],
    ]);

    const result = await service.import(file, true, false);

    expect(result.rows.map((row) => row.status)).toEqual(['update', 'new']);
    expect(result.created).toBe(0);
    expect(bulkCreate).not.toHaveBeenCalled();
  });

  it('reports row errors and writes nothing when any row is bad', async () => {
    const { service, bulkCreate } = build([]);
    const file = await workbookFile([
      ['A1', 'x', 'abc', '', '', ''],
      ['', 'no code', '1', '', '', ''],
      ['A1', 'ok', '1', '', '', ''],
      ['A1', 'dup', '1', '', '', ''],
    ]);

    const result = await service.import(file, false, false);

    expect(result.failed).toBe(3);
    expect(result.rows[3]?.reason).toContain('יותר מפעם');
    expect(result.rows[0]?.reason).toContain('הכמות');
    expect(result.rows[1]?.reason).toContain('מק״ט');
    expect(bulkCreate).not.toHaveBeenCalled();
  });

  it('commits, normalises a decimal comma and removes rows missing from the file on request', async () => {
    const { service, bulkCreate, destroy } = build(['A1', 'OLD']);
    const file = await workbookFile([['A1', 'צינור', '2,5', 'יח׳', 'מדף', '']]);

    const result = await service.import(file, false, true);

    expect(result).toMatchObject({ created: 0, updated: 1, removed: 1 });
    expect(bulkCreate.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ code: 'A1', quantity: '2.5' }),
    ]);
    expect(destroy).toHaveBeenCalled();
  });

  it('keeps rows that are not in the file unless removal is requested', async () => {
    const { service, destroy } = build(['A1', 'OLD']);
    const file = await workbookFile([['A1', '', '', '', '', '']]);

    await service.import(file, false, false);

    expect(destroy).not.toHaveBeenCalled();
  });

  it('refuses a workbook whose headers are not the template', async () => {
    const { service } = build([]);
    const workbook = new Workbook();
    workbook.addWorksheet(STOCK_IMPORT.SHEET).addRow(['a', 'b']);
    const file = {
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
      originalname: 'x.xlsx',
    } as Express.Multer.File;

    await expect(service.import(file, true, false)).rejects.toThrow('headers');
  });
});
