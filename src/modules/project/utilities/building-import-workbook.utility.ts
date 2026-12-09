import { Workbook } from 'exceljs';
import { Readable } from 'node:stream';
import { UnprocessableEntityException } from '@nestjs/common';
import { BUILDING_IMPORT } from '../constants/building-import.constant';
import { validateArchiveFile } from '@Utilities/drive-upload-archive.utility';

export interface IBuildingWorkbookRow {
  cells: string[];
  rowNumber: number;
}

const invalid = (message: string): never => {
  throw new UnprocessableEntityException(message);
};

export const createBuildingTemplate = async (): Promise<Buffer> => {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(BUILDING_IMPORT.SHEET, {
    views: [{ rightToLeft: true }],
  });
  sheet.addRow([...BUILDING_IMPORT.HEADERS]);
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column) => {
    column.width = 26;
    column.numFmt = '@';
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
};

export const readBuildingWorkbook = async (
  file: Pick<Express.Multer.File, 'originalname' | 'buffer'>,
): Promise<IBuildingWorkbookRow[]> => {
  if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
    invalid('Only XLSX files are supported');
  }
  if (
    file.buffer.length === 0 ||
    file.buffer.length > BUILDING_IMPORT.MAX_FILE_BYTES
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
  const sheet = workbook.getWorksheet(BUILDING_IMPORT.SHEET);
  if (!sheet) {
    return invalid('Required buildings worksheet is missing');
  }
  if (sheet.rowCount > BUILDING_IMPORT.MAX_ROWS + 1) {
    invalid(
      `Import supports at most ${BUILDING_IMPORT.MAX_ROWS} rows per file`,
    );
  }
  const headerRow = sheet.getRow(1);
  const headersMatch = BUILDING_IMPORT.HEADERS.every(
    (header, index) => headerRow.getCell(index + 1).text === header,
  );
  if (!headersMatch || sheet.columnCount !== BUILDING_IMPORT.HEADERS.length) {
    invalid('Column headers must match the official template in order');
  }

  const rows: IBuildingWorkbookRow[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      return;
    }
    const cells = BUILDING_IMPORT.HEADERS.map((_, index) => {
      const cell = row.getCell(index + 1);
      return (cell.formula ? '' : cell.text)
        .trim()
        .slice(0, BUILDING_IMPORT.MAX_CELL_CHARACTERS);
    });
    if (cells.some((cell) => cell !== '')) {
      rows.push({ rowNumber, cells });
    }
  });
  return rows;
};
