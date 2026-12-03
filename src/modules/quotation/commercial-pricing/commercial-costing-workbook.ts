import ExcelJS from 'exceljs';
import type { ICommercialPricedOption } from './commercial-pricing';
import type { ICommercialTakeoff } from './commercial-takeoff.interface';

export interface ICommercialCostingEvidence {
  kind: 'commercial';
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
    sheet.getColumn(1).width = 30;
    sheet.getColumn(10).width = 36;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
