import { Workbook } from 'exceljs';
import { Readable } from 'node:stream';
import { UnprocessableEntityException } from '@nestjs/common';
import { STOCK_IMPORT } from '../constants/stock-import.constant';
import type { IStockWorkbookRow } from '../interfaces/stock-import.interface';
import { validateArchiveFile } from '@Utilities/drive-upload-archive.utility';

const invalid = (message: string): never => {
  throw new UnprocessableEntityException(message);
};

export const createStockTemplate = async (): Promise<Buffer> => {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(STOCK_IMPORT.SHEET, {
    views: [{ rightToLeft: true }],
  });
  sheet.addRow([...STOCK_IMPORT.HEADERS]);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column) => {
    column.width = 24;
  });
  sheet.getColumn(1).numFmt = '@';

  return Buffer.from(await workbook.xlsx.writeBuffer());
};

export const readStockWorkbook = async (
  file: Pick<Express.Multer.File, 'originalname' | 'buffer'>,
): Promise<IStockWorkbookRow[]> => {
  if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
    invalid('Only XLSX files are supported');
  }
  if (
    file.buffer.length === 0 ||
    file.buffer.length > STOCK_IMPORT.MAX_FILE_BYTES
  ) {
    invalid('File is empty or exceeds the 5 MB limit');
  }
  const workbook = new Workbook();
  try {
    await validateArchiveFile(file.originalname, file.buffer);
    await workbook.xlsx.read(Readable.from([file.buffer]));
  } catch {
    invalid('File is not a valid and safe XLSX workbook');
  }
  const sheet = workbook.getWorksheet(STOCK_IMPORT.SHEET);
  if (!sheet) {
    return invalid('Required stock worksheet is missing');
  }
  if (sheet.rowCount > STOCK_IMPORT.MAX_ROWS + 1) {
    invalid(`Import supports at most ${STOCK_IMPORT.MAX_ROWS} rows per file`);
  }
  const headerRow = sheet.getRow(1);
  const headersMatch = STOCK_IMPORT.HEADERS.every(
    (header, index) => headerRow.getCell(index + 1).text.trim() === header,
  );
  if (!headersMatch) {
    invalid('Column headers must match the official template in order');
  }
  const rows: IStockWorkbookRow[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      return;
    }
    const cells = STOCK_IMPORT.HEADERS.map((_, index) => {
      const cell = row.getCell(index + 1);

      return (cell.formula ? '' : cell.text)
        .trim()
        .slice(0, STOCK_IMPORT.MAX_CELL_CHARACTERS);
    });
    if (cells.some((cell) => cell !== '')) {
      rows.push({ rowNumber, cells });
    }
  });

  return rows;
};
