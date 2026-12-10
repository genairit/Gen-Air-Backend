import {
  STOCK_IMPORT,
  STOCK_IMPORT_STATUS,
} from './constants/stock-import.constant';

import type {
  IStockImportRow,
  IStockWorkbookRow,
  IStockImportResult,
} from './interfaces/stock-import.interface';

import {
  readStockWorkbook,
  createStockTemplate,
} from './utilities/stock-import-workbook.utility';

import { Op, Transaction } from 'sequelize';
import { StockItem } from './entities/stock-item.entity';
import { Injectable, BadRequestException } from '@nestjs/common';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

interface IParsedRow {
  code: string;
  unit: string;
  notes: string;
  location: string;
  description: string;
  quantity: string | null;
}

const QUANTITY = /^\d{1,11}([.,]\d{1,3})?$/;
const COLUMN = {
  CODE: 0,
  DESCRIPTION: 1,
  QUANTITY: 2,
  UNIT: 3,
  LOCATION: 4,
  NOTES: 5,
};

/** Admin upload of the warehouse stock list (the prototype shows a list "once it arrives"): upsert by code, optionally drop rows missing from the file. */
@Injectable()
export class StockImportService {
  constructor(private readonly transactions: DatabaseTransactionService) {}

  template(): Promise<Buffer> {
    return createStockTemplate();
  }

  async import(
    file: Express.Multer.File | null,
    dryRun: boolean,
    removeMissing: boolean,
  ): Promise<IStockImportResult> {
    if (!file) {
      throw new BadRequestException('An XLSX file is required');
    }
    const workbookRows = await readStockWorkbook(file);

    return this.transactions.run(async (transaction) => {
      const result = await this.plan(workbookRows, removeMissing, transaction);
      if (!dryRun && result.failed === 0) {
        await this.commit(result.plan, result.removeCodes, transaction);
      }
      const { rows, failed } = result;

      return {
        dryRun,
        failed,
        rows,
        total: rows.length,
        created:
          dryRun || failed
            ? 0
            : rows.filter((row) => row.status === STOCK_IMPORT_STATUS.NEW)
                .length,
        updated:
          dryRun || failed
            ? 0
            : rows.filter((row) => row.status === STOCK_IMPORT_STATUS.UPDATE)
                .length,
        removed: dryRun || failed ? 0 : result.removeCodes.length,
      };
    });
  }

  private async plan(
    workbookRows: IStockWorkbookRow[],
    removeMissing: boolean,
    transaction: Transaction,
  ): Promise<{
    failed: number;
    rows: IStockImportRow[];
    plan: IParsedRow[];
    removeCodes: string[];
  }> {
    const existing = new Set(
      (await StockItem.findAll({ attributes: ['code'], transaction })).map(
        (item) => item.code,
      ),
    );
    const seen = new Set<string>();
    const plan: IParsedRow[] = [];
    const rows = workbookRows.map((row): IStockImportRow => {
      const parsed = this.parse(row.cells);
      const code = row.cells[COLUMN.CODE] ?? '';
      const reason =
        typeof parsed === 'string'
          ? parsed
          : seen.has(parsed.code)
            ? 'מק״ט מופיע יותר מפעם אחת בקובץ'
            : null;
      if (reason || typeof parsed === 'string') {
        return {
          code,
          rowNumber: row.rowNumber,
          status: STOCK_IMPORT_STATUS.ERROR,
          reason,
        };
      }
      seen.add(parsed.code);
      plan.push(parsed);

      return {
        code: parsed.code,
        reason: null,
        rowNumber: row.rowNumber,
        status: existing.has(parsed.code)
          ? STOCK_IMPORT_STATUS.UPDATE
          : STOCK_IMPORT_STATUS.NEW,
      };
    });
    const failed = rows.filter(
      (row) => row.status === STOCK_IMPORT_STATUS.ERROR,
    ).length;
    const removeCodes = removeMissing
      ? [...existing].filter((code) => !seen.has(code))
      : [];

    return { failed, rows, plan, removeCodes };
  }

  private parse(cells: string[]): IParsedRow | string {
    const code = cells[COLUMN.CODE] ?? '';
    const quantity = (cells[COLUMN.QUANTITY] ?? '').replace(/\s/g, '');
    const limits = STOCK_IMPORT.LIMITS;
    if (!code) {
      return 'חסר מק״ט';
    }
    if (code.length > limits.CODE) {
      return 'מק״ט ארוך מדי';
    }
    if (quantity && !QUANTITY.test(quantity)) {
      return 'הכמות חייבת להיות מספר חיובי';
    }
    const text = (index: number, max: number): string =>
      (cells[index] ?? '').slice(0, max);

    return {
      code,
      quantity: quantity ? quantity.replace(',', '.') : null,
      description: text(COLUMN.DESCRIPTION, limits.DESCRIPTION),
      unit: text(COLUMN.UNIT, limits.UNIT),
      location: text(COLUMN.LOCATION, limits.LOCATION),
      notes: text(COLUMN.NOTES, limits.NOTES),
    };
  }

  private async commit(
    plan: IParsedRow[],
    removeCodes: string[],
    transaction: Transaction,
  ): Promise<void> {
    await StockItem.bulkCreate(plan, {
      transaction,
      updateOnDuplicate: [
        'description',
        'quantity',
        'unit',
        'location',
        'notes',
        'updatedAt',
      ],
    });
    if (removeCodes.length) {
      await StockItem.destroy({
        where: { code: { [Op.in]: removeCodes } },
        transaction,
      });
    }
  }
}
