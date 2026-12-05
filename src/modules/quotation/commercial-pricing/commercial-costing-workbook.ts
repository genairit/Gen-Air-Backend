import ExcelJS from 'exceljs';
import Decimal from 'decimal.js';
import { DEFAULT_VAT_RATE } from '../constants/quotation.constant';
import type { ICommercialPricedOption } from './commercial-pricing';
import type { ICommercialTakeoff } from './commercial-takeoff.interface';

export interface ICommercialCostingEvidence {
  kind: 'commercial';
  questions?: string[];
  takeoff: ICommercialTakeoff;
  options: ICommercialPricedOption[];
}

function uniqueSheetName(name: string, index: number): string {
  const clean = name.replace(/[[\]:*?/\\]/g, ' ').trim();
  return `${index + 1} ${clean}`.slice(0, 31);
}

export async function commercialCostingWorkbook(
  evidence: ICommercialCostingEvidence,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const scope = workbook.addWorksheet('היקף ותוכניות', {
    views: [{ rightToLeft: true }],
  });
  scope.addRow(['היקף']);
  for (const value of evidence.takeoff.inclusions) scope.addRow([value]);
  scope.addRow(['החרגות']);
  for (const value of evidence.takeoff.exclusions) scope.addRow([value]);
  scope.addRow(['יצרן', evidence.takeoff.manufacturer]);
  scope.addRow(['פערים ושאלות פתוחות']);
  for (const question of evidence.questions ?? evidence.takeoff.questions)
    scope.addRow([question]);
  scope.addRow(['גיליון צפוי', 'מהדורה']);
  for (const sheet of evidence.takeoff.expectedSheets)
    scope.addRow([sheet.number, sheet.revision]);
  scope.addRow([
    'גיליון שהתקבל',
    'מהדורה',
    'קובץ',
    'עמוד',
    'מידה ידועה',
    'מידה נמדדת',
  ]);
  for (const sheet of evidence.takeoff.receivedSheets) {
    scope.addRow([
      sheet.number,
      sheet.revision,
      sheet.sourceId,
      sheet.page,
      sheet.knownDimensionMetres,
      sheet.drawingDimensionMetres,
    ]);
  }

  evidence.options.forEach((option, index) => {
    const sheet = workbook.addWorksheet(uniqueSheetName(option.name, index), {
      views: [{ rightToLeft: true }],
    });
    sheet.addRow([
      'תיאור',
      'מערכת',
      'קומה',
      'מעגל',
      'כמות',
      'יחידה',
      'גיליון',
      'מהדורה',
      'מיקום',
      'בסיס מדידה',
      'גרסת מחיר',
      'קובץ מחיר',
      'עמוד מחיר',
      'נטו מתואם',
      'עלות התקנה',
      'מחיר מכירה ליחידה',
      'עלות כוללת',
      'מכירה כוללת',
      'מק״ט קטלוג',
      'בסיס מחיר מכירה',
    ]).font = { bold: true };
    for (const item of option.costLines) {
      const m = item.measured;
      const s = item.source;
      const n = sheet.rowCount + 1;
      sheet.addRow([
        m.description,
        m.system,
        m.floor,
        m.circuit,
        m.quantity,
        m.unit,
        m.sheetNumber,
        m.revision,
        m.location,
        m.basis,
        s.version,
        s.sourceId,
        s.page,
        Number(item.adjustedNet),
        s.installationCost,
        Number(item.unitSale),
        {
          formula: `ROUND(E${n}*(N${n}+O${n}),2)`,
          result: Number(item.totalCost),
        },
        { formula: `ROUND(E${n}*P${n},2)`, result: Number(item.totalSale) },
        item.catalogueItem?.sku ?? null,
        item.catalogueItem?.catalogueSale
          ? 'כרטיס פריט'
          : s.kind === 'supplier_offer'
            ? 'הצעת ספק'
            : 'מחירון מתועד',
      ]);
    }
    const end = sheet.rowCount;
    const overhead = evidence.takeoff.options[index]?.generalExpenses;
    const overheadRow = sheet.addRow(['הוצאות כלליות']);
    overheadRow.getCell(17).value = overhead ?? null;
    const total = sheet.addRow(['סה״כ']);
    total.font = { bold: true };
    total.getCell(17).value = {
      formula:
        end > 1
          ? `SUM(Q2:Q${end})+Q${overheadRow.number}`
          : `Q${overheadRow.number}`,
      result: Number(option.totalCost),
    };
    total.getCell(18).value = {
      formula: end > 1 ? `SUM(R2:R${end})` : '0',
      result: Number(option.totalSale),
    };
    const margin = sheet.addRow(['רווח גולמי']);
    margin.getCell(18).value =
      option.grossMargin === null
        ? null
        : {
            formula: `(R${total.number}-Q${total.number})/R${total.number}`,
            result: Number(option.grossMargin) / 100,
          };
    margin.getCell(18).numFmt = '0.00%';
    const vatRate = new Decimal(DEFAULT_VAT_RATE).div(100);
    const sale = new Decimal(option.totalSale);
    const vat = sale.times(vatRate).toDecimalPlaces(2);
    const vatRow = sheet.addRow([`מע״מ ${DEFAULT_VAT_RATE}%`]);
    vatRow.getCell(18).value = {
      formula: `ROUND(R${total.number}*${vatRate.toString()},2)`,
      result: vat.toNumber(),
    };
    const withVat = sheet.addRow(['סה״כ כולל מע״מ']);
    withVat.getCell(18).value = {
      formula: `R${total.number}+R${vatRow.number}`,
      result: sale.plus(vat).toNumber(),
    };
    const systems = new Map<string, number[]>();
    option.costLines.forEach((line, index) => {
      const system = line.measured.system;
      systems.set(system, [...(systems.get(system) ?? []), index + 2]);
    });
    if (systems.size) sheet.addRow(['סיכום לפי מערכת']);
    for (const [system, rows] of systems) {
      const summary = sheet.addRow([system]);
      for (const [column, key] of [
        ['Q', 'totalCost'],
        ['R', 'totalSale'],
      ] as const) {
        summary.getCell(column).value = {
          formula: `SUMIF(B2:B${end},A${summary.number},${column}2:${column}${end})`,
          result: rows
            .reduce(
              (sum, row) => sum.plus(option.costLines[row - 2][key]),
              new Decimal(0),
            )
            .toNumber(),
        };
      }
    }
    sheet.getColumn(1).width = 30;
    sheet.getColumn(10).width = 36;
  });
  const takeoff = workbook.addWorksheet('כמויות מהתוכניות', {
    views: [{ rightToLeft: true }],
  });
  takeoff.addRow([
    'חלופה',
    'מערכת',
    'קומה',
    'מעגל',
    'תיאור',
    'יחידה',
    'כמות',
    'גיליון',
    'מהדורה',
    'מיקום',
    'בסיס מדידה',
    'אימות',
  ]).font = { bold: true };
  for (const option of evidence.takeoff.options) {
    for (const line of option.lines) {
      takeoff.addRow([
        option.name,
        line.system,
        line.floor,
        line.circuit,
        line.description,
        line.unit,
        line.quantity,
        line.sheetNumber,
        line.revision,
        line.location,
        line.basis,
        line.reconciled ? 'אומת מול המקור' : 'דרוש אימות',
      ]);
    }
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
