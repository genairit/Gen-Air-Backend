import ExcelJS from 'exceljs';
import { priceCommercialTakeoff } from './commercial-pricing';
import { commercialTakeoffSchema } from './commercial-extraction';
import type { TArchitectCatalogueItem } from '../architect-catalogue';
import type { ICommercialTakeoff } from './commercial-takeoff.interface';
import { commercialCostingWorkbook } from './commercial-costing-workbook';

const fixture = (): ICommercialTakeoff => ({
  expectedSheets: [{ number: 'M-04', revision: '2' }],
  receivedSheets: [
    {
      number: 'M-04',
      revision: '2',
      sourceId: 'drive-input',
      page: 1,
      knownDimensionMetres: 5,
      drawingDimensionMetres: 5,
    },
  ],
  inclusions: ['אספקה והתקנה'],
  exclusions: [],
  manufacturer: '',
  targetMargin: null,
  questions: [],
  options: [
    {
      name: 'חלופה א',
      generalExpenses: 10,
      lines: [
        {
          sheetNumber: 'M-04',
          revision: '2',
          location: 'חדר 1',
          system: 'VRF',
          floor: '1',
          circuit: 'C1',
          description: 'יחידה פנימית',
          kind: 'equipment',
          unit: 'יחידה',
          quantity: 2,
          basis: 'טבלת ציוד לפי קומה',
          reconciled: true,
          priceSources: [
            {
              sourceId: 'drive-input',
              page: 2,
              version: '2026-12',
              kind: 'price_list',
              net: 650,
              installationCost: 50,
              installationSelling: 100,
              sellingRate: null,
            },
          ],
        },
      ],
    },
  ],
});

describe('commercial HVAC pricing', () => {
  it('uses the supplier quote before the price list and divides equipment cost by 0.65', () => {
    const data = fixture();
    const line = data.options[0].lines[0];
    line.priceSources.push({
      ...line.priceSources[0],
      kind: 'supplier_offer',
      net: 520,
      version: 'supplier-02',
    });
    const result = priceCommercialTakeoff(data);
    expect(result.questions).toEqual([]);
    expect(result.options[0]).toMatchObject({
      totalCost: '1150.00',
      totalSale: '1800.00',
      costLines: [
        {
          adjustedNet: '520.000000',
          unitSale: '900.00',
          source: { version: 'supplier-02' },
        },
      ],
    });
  });

  it('uses the saved commercial item and selling rate while keeping the supplier cost', () => {
    const data = fixture();
    const line = data.options[0].lines[0];
    line.kind = 'other';
    line.catalogueReference = 'INST-01';
    line.priceSources[0].sellingRate = 2000;
    const item: TArchitectCatalogueItem = {
      id: 'saved-installation',
      sku: 'INST-01',
      description: 'התקנה',
      unit: "יח'",
      price: '1500',
      capacityBtu: null,
    };
    const catalogue = new Map([['INST-01', item]]);
    const result = priceCommercialTakeoff(data, catalogue);
    expect(result.questions).toEqual([]);
    expect(result.options[0].totalSale).toBe('3000.00');
    expect(result.options[0].totalCost).toBe('1410.00');
    expect(result.options[0].quoteLines[0]).toMatchObject({
      sku: item.sku,
      catalogueItemId: item.id,
      unitPrice: '1500.00',
    });

    line.priceSources.push({
      ...line.priceSources[0],
      kind: 'supplier_offer',
      sellingRate: 1200,
    });
    const supplier = priceCommercialTakeoff(data, catalogue);
    expect(supplier.options[0].quoteLines[0].unitPrice).toBe('1300.00');
    expect(supplier.options[0].costLines[0].catalogueItem?.catalogueSale).toBe(
      false,
    );
  });

  it('asks for a valid match when the source explicitly identifies a catalog item', () => {
    const data = fixture();
    data.options[0].lines[0].catalogueReference = 'MISSING-01';
    const result = priceCommercialTakeoff(data);
    expect(result.questions.join(' ')).toContain('MISSING-01');
    expect(result.options[0].quoteLines).toEqual([]);
  });

  it('applies the allowance to sheet metal and piping and combines piping by circuit', () => {
    const data = fixture();
    const line = data.options[0].lines[0];
    const rate = { ...line.priceSources[0], net: 100, sellingRate: 300 };
    for (const [kind, description] of [
      ['sheet_metal', 'תעלה'],
      ['refrigerant_piping', 'צנרת זוג א'],
      ['refrigerant_piping', 'צנרת זוג ב'],
    ] as const) {
      data.options[0].lines.push({
        ...line,
        kind,
        description,
        priceSources: [rate],
      });
    }
    const price = priceCommercialTakeoff(data);
    expect(price.questions).toEqual([]);
    expect(price.options[0].costLines.map((row) => row.adjustedNet)).toEqual([
      '650.000000',
      '115.000000',
      '115.000000',
      '115.000000',
    ]);
    expect(
      price.options[0].quoteLines.find((row) => row.unit === 'קומפלט'),
    ).toMatchObject({ quantity: '1', total: '1600.00' });
  });

  it('blocks a missing sheet, unverifiable scale, rate or low overall margin', () => {
    const missing = fixture();
    missing.expectedSheets.push({ number: 'M-07', revision: '1' });
    missing.receivedSheets[0].knownDimensionMetres = null;
    expect(priceCommercialTakeoff(missing).questions.join('\n')).toMatch(
      /M-07.*\n.*M-04|M-04.*\n.*M-07/,
    );
    const rate = fixture();
    rate.options[0].lines[0].priceSources = [];
    expect(priceCommercialTakeoff(rate).questions.join('\n')).toContain(
      'חסר מחיר',
    );
    const margin = fixture();
    margin.options[0].generalExpenses = 500;
    expect(priceCommercialTakeoff(margin).questions.join('\n')).toContain(
      'נמוך מהיעד',
    );
  });

  it('accepts a sheet without a printed number and asks about it instead of failing', () => {
    const unnumbered = fixture();
    unnumbered.receivedSheets[0].number = '';
    unnumbered.options[0].lines[0].sheetNumber = '';
    expect(commercialTakeoffSchema.validate(unnumbered).error).toBeUndefined();
    const { questions, options } = priceCommercialTakeoff(unnumbered);
    expect(questions).toContain(
      'לא נמצא מספר גיליון מודפס בעמוד 1 של קובץ drive-input.',
    );
    expect(options[0].quoteLines).toEqual([]);
  });

  it('exports an RTL workbook with source references, prices and formulas', async () => {
    const takeoff = fixture();
    const pricing = priceCommercialTakeoff(takeoff);
    const buffer = await commercialCostingWorkbook({
      kind: 'commercial',
      takeoff,
      options: pricing.options,
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(buffer));
    const costing = workbook.worksheets[1];
    expect(costing.views[0].rightToLeft).toBe(true);
    expect(costing.getCell('K2').value).toBe('2026-12');
    expect(costing.getCell('R2').value).toMatchObject({
      formula: 'ROUND(E2*P2,2)',
      result: 2200,
    });
    expect(costing.getCell('Q4').value).toMatchObject({ result: 1410 });
  });
});
