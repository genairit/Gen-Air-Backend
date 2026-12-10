import { Workbook } from 'exceljs';
import { Injectable } from '@nestjs/common';
import { BoqEstimateService } from './boq-estimate.service';

const SHEET_NAME_MAX = 31;
const SHEET_INVALID = /[\\/?*[\]:]/g;

/** Excel copy of an estimate: a summary sheet, a sheet per type and the smoke section. */
@Injectable()
export class BoqEstimateExportService {
  constructor(private readonly estimates: BoqEstimateService) {}

  async export(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const estimate = await this.estimates.get(id);
    const { result } = estimate;
    const book = new Workbook();

    const summary = book.addWorksheet('סיכום', {
      views: [{ rightToLeft: true }],
    });
    summary.columns = [
      { header: 'סוג', width: 32 },
      { header: 'כמות', width: 10 },
      { header: 'מחיר ליחידה', width: 16 },
      { header: 'סה"כ', width: 16 },
    ];
    summary.getRow(1).font = { bold: true };
    result.types.forEach((type) =>
      summary.addRow([
        type.name,
        type.count,
        type.total,
        type.total * type.count,
      ]),
    );
    if (result.smoke.length) {
      summary.addRow([
        'שחרור עשן ואוורור ציבורי',
        1,
        result.smokeTotal,
        result.smokeTotal,
      ]);
    }
    summary.addRow([]);
    summary.addRow(['סה"כ לפני מע"מ', '', '', result.total]).font = {
      bold: true,
    };
    summary.getColumn(3).numFmt = '#,##0.00';
    summary.getColumn(4).numFmt = '#,##0.00';

    const used = new Set<string>(['סיכום']);
    const sheetName = (name: string): string => {
      const base = (name || 'סוג')
        .replace(SHEET_INVALID, ' ')
        .slice(0, SHEET_NAME_MAX - 3);
      let candidate = base;
      for (let index = 2; used.has(candidate); index += 1) {
        candidate = `${base} ${index}`;
      }
      used.add(candidate);

      return candidate;
    };

    result.types.forEach((type) => {
      const sheet = book.addWorksheet(sheetName(type.name), {
        views: [{ rightToLeft: true }],
      });
      sheet.columns = [
        { header: 'מק"ט', width: 14 },
        { header: 'תיאור', width: 50 },
        { header: 'יחידה', width: 8 },
        { header: 'כמות', width: 10 },
        { header: 'מחיר', width: 14 },
        { header: 'סה"כ', width: 14 },
        { header: 'הערה', width: 50 },
      ];
      sheet.getRow(1).font = { bold: true };
      type.lines.forEach((line) =>
        sheet.addRow([
          line.code,
          line.description,
          line.unit,
          line.qty,
          line.price,
          line.total,
          line.how,
        ]),
      );
      sheet.addRow([]);
      sheet.addRow(['', 'סה"כ ליחידה', '', '', '', type.total]).font = {
        bold: true,
      };
      sheet.getColumn(5).numFmt = '#,##0.00';
      sheet.getColumn(6).numFmt = '#,##0.00';
    });

    if (result.smoke.length) {
      const sheet = book.addWorksheet(sheetName('שחרור עשן'), {
        views: [{ rightToLeft: true }],
      });
      sheet.columns = [
        { header: 'מק"ט', width: 14 },
        { header: 'תיאור', width: 60 },
        { header: 'יחידה', width: 8 },
        { header: 'כמות', width: 10 },
        { header: 'מחיר', width: 14 },
        { header: 'סה"כ', width: 14 },
        { header: 'הערה', width: 40 },
      ];
      sheet.getRow(1).font = { bold: true };
      result.smoke.forEach((line) =>
        sheet.addRow([
          line.code,
          line.description,
          line.unit,
          line.qty,
          line.price,
          line.total,
          line.note,
        ]),
      );
      sheet.getColumn(5).numFmt = '#,##0.00';
      sheet.getColumn(6).numFmt = '#,##0.00';
    }

    const list =
      estimate.data.frozenPrices ?? (await this.estimates.settings()).prices;
    const priceSheet = book.addWorksheet('מחירון', {
      views: [{ rightToLeft: true }],
    });
    priceSheet.columns = [
      { header: 'קוד', width: 14 },
      { header: 'תיאור', width: 60 },
      { header: 'יחידה', width: 8 },
      { header: 'מחיר', width: 14 },
      { header: 'קטגוריה', width: 20 },
    ];
    priceSheet.getRow(1).font = { bold: true };
    list.forEach((item) =>
      priceSheet.addRow([
        item.code,
        item.description,
        item.unit,
        Number(estimate.data.projPrices?.[item.code] ?? item.price),
        item.category,
      ]),
    );
    priceSheet.getColumn(4).numFmt = '#,##0.00';

    const buffer = Buffer.from(await book.xlsx.writeBuffer());
    const safe = estimate.name.replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'boq';

    return { buffer, filename: `${safe}.xlsx` };
  }
}
