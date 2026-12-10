import {
  toTsv,
  quotationRows,
  quotationFileName,
} from './utilities/quotation-export.utility';

import { Workbook } from 'exceljs';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { QuotationService } from './quotation.service';
import { ProviderNames } from '@Providers/database/provider-names';
import { AppSettingService } from '@Modules/app-setting/app-setting.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { resolveQuotationCompany } from './utilities/quotation-company.utility';
import { APP_SETTING_KEYS } from '@Modules/app-setting/constants/app-setting.constant';

export type TQuotationExportFormat = 'xlsx' | 'tsv';

export interface IQuotationExport {
  mime: string;
  buffer: Buffer;
  filename: string;
}

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TSV_MIME = 'text/tab-separated-values; charset=utf-8';
const COLUMN_WIDTHS = [14, 60, 10, 8, 12, 14];
const SHEET_NAME = 'הצעת מחיר';

/** Excel and tab-separated copies of a quotation, named like the PDF. */
@Injectable()
export class QuotationExportService {
  constructor(
    private readonly quotations: QuotationService,
    private readonly settings: AppSettingService,
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async export(
    id: string,
    format: TQuotationExportFormat,
    actor: IAuthorizedUser,
  ): Promise<IQuotationExport> {
    const quotation = await this.quotations.getForActor(id, actor);
    const customerName = await this.customerName(quotation.customerId);
    const company = resolveQuotationCompany(
      (await this.settings.getByKey(APP_SETTING_KEYS.COMPANY))?.value,
    );
    const rows = quotationRows(quotation, customerName, company.name);
    const filename = quotationFileName(quotation, customerName, format);
    if (format === 'tsv') {
      return {
        buffer: Buffer.from(toTsv(rows), 'utf8'),
        filename,
        mime: TSV_MIME,
      };
    }
    const book = new Workbook();
    const sheet = book.addWorksheet(SHEET_NAME, {
      views: [{ rightToLeft: true }],
    });
    sheet.columns = COLUMN_WIDTHS.map((width) => ({ width }));
    rows.forEach((row) => sheet.addRow(row));

    return {
      buffer: Buffer.from(await book.xlsx.writeBuffer()),
      filename,
      mime: XLSX_MIME,
    };
  }

  private async customerName(customerId: string): Promise<string> {
    const [row] = await this.sequelize.query<{ name: string }>(
      'SELECT name FROM customers WHERE id = $id',
      { type: QueryTypes.SELECT, bind: { id: customerId } },
    );

    return row?.name ?? '';
  }
}
