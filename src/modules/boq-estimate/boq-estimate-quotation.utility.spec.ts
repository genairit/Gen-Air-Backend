import type {
  IBoqEstimateData,
  IBoqEstimateResult,
} from './boq-estimate.interface';

import {
  toBoqQuoteLines,
  boqCustomerNote,
} from './boq-estimate-quotation.utility';

const data: IBoqEstimateData = {
  types: [
    { id: 't1', name: 'דירה 24', count: 3, system: 'mc', equip: 'MC-54000' },
    { id: 't2', name: 'דירת הכנה', count: 0, system: 'prep', floor: ' 5 ' },
  ],
};

const result = {
  types: [
    { id: 't1', ac: 1000.456, vent: 200, count: 3, total: 0, lines: [] },
    { id: 't2', ac: 500, vent: 0, count: 1, total: 0, lines: [] },
  ],
  smoke: [
    {
      qty: 2,
      code: 'S1',
      unit: "יח'",
      note: 'חניון',
      price: 150,
      total: 300,
      group: 'שחרור עשן',
      description: 'מפוח',
    },
  ],
  missing: [],
  total: 0,
  typesTotal: 0,
  smokeTotal: 0,
} as unknown as IBoqEstimateResult;

describe('toBoqQuoteLines', () => {
  const lines = toBoqQuoteLines(data, 'ac', result);

  it('writes one line per apartment type priced per apartment', () => {
    expect(lines[0]).toMatchObject({
      sku: '000',
      unit: 'דירה',
      quantity: '3',
      unitPrice: '1200.46',
      areaName: 'מיזוג אוויר – דירות',
    });
    expect(lines[0].description).toBe(
      'דירה 24 · מיני מרכזי MC-54000 · ביצוע מלא',
    );
    expect(lines[0].catalogueItemId).toBeTruthy();
  });

  it('treats a missing count as one apartment and names preparation scope', () => {
    expect(lines[1].quantity).toBe('1');
    expect(lines[1].description).toContain('הכנה בלבד');
    expect(lines[1].description.startsWith('קומה 5 · דירת הכנה')).toBe(true);
  });

  it('groups smoke lines by price-list group and keeps the note', () => {
    expect(lines[2]).toMatchObject({
      areaId: 'smoke:שחרור עשן',
      areaName: 'שחרור עשן',
      quantity: '2',
      total: '300.00',
    });
    expect(lines[2].description).toBe('מפוח · חניון');
  });

  it('names install-only scope', () => {
    expect(toBoqQuoteLines(data, 'install', result)[0].description).toContain(
      'התקנה בלבד',
    );
  });
});

describe('boqCustomerNote', () => {
  const result = (groups: string[]) =>
    ({ smoke: groups.map((group) => ({ group })) }) as never;

  it('says what is left out unless the public smoke group is priced', () => {
    expect(boqCustomerNote(result([]))).toContain('ללא שחרור עשן');
    expect(boqCustomerNote(result(['שחרור עשן ואוורור ציבורי']))).not.toContain(
      'ללא שחרור עשן',
    );
    expect(boqCustomerNote(result([]))).toMatch(
      /\nההצעה מבוססת על תוכניות היועץ\.$/,
    );
  });
});
