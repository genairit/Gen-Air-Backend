import {
  round2,
  smokeSale,
  sumExpression,
  computeEstimate,
} from './boq-estimate.engine';

import type {
  IBoqType,
  IBoqParams,
  IBoqPriceItem,
  IBoqSmokeItem,
  IBoqPricingContext,
} from './boq-estimate.interface';

const price = (
  code: string,
  value: number,
  category: string,
  unit = "יח'",
  description = code,
): [string, IBoqPriceItem] => [
  code,
  { code, description, unit, price: value, category, sortOrder: 0 },
];

const params: IBoqParams = {
  ductSpare: 30,
  bendMeters: 1,
  divWarn: 1.3,
  divPick: 1.2,
  divHydro: 1.6,
  floorH: 3.3,
  heatKitMax: 100,
  heatKitBtu: 30000,
  ventDisc: 20,
  minMcBtu: 0,
};

const smoke = (
  code: string,
  net: number,
  kind: IBoqSmokeItem['kind'],
  waste = false,
  unit = "יח'",
): [string, IBoqSmokeItem] => [
  code,
  { code, description: code, unit, net, kind, waste, group: 'g', sortOrder: 0 },
];

const context: IBoqPricingContext = {
  params,
  prices: new Map([
    price('MC-54000', 7358.4, 'ציוד', "יח'", 'מזגן מיני מרכזי 54,000 BTU'),
    price('IN-MC', 7500, 'התקנה'),
    price('IN-TH', 100, 'התקנה'),
    price('IN-PI', 150, 'התקנה', 'מ"א'),
    price('IN-GR', 300, 'התקנה', 'מ"א'),
    price('IN-GA', 300, 'התקנה'),
    price('IN-GM', 200, 'התקנה'),
    price('DU-MR', 1300, 'התקנה'),
    price('DU-PM', 220, 'התקנה', 'מ"א'),
    price('FN-250', 1200, 'אוורור'),
    price('VR-18', 10000, 'ציוד', "יח'", 'מעבה VRF 18,000 BTU'),
    price('EV-9', 2000, 'ציוד', "יח'", 'מאייד 9,000 BTU'),
    price('IN-VC', 5000, 'התקנה'),
    price('BR-01', 1000, 'ציוד'),
    price('TH-01', 213, 'ציוד'),
    price('IN-VM', 5000, 'התקנה'),
  ]),
  smokeItems: new Map([
    smoke('SM-FAN', 10000, 'fan'),
    smoke('SM-FANR', 4000, 'fanr'),
    smoke('SM-D125', 150, 'raam', true, 'מ"ר'),
    smoke('PI', 40, 'pipe'),
    smoke('LG', 1000, 'lg'),
    smoke('HI', 1000, 'hisense'),
    smoke('ACP-U', 100, 'acp'),
    smoke('FIX', 5900, 'fixed'),
    smoke('OFFER', 0, 'offer'),
  ]),
  catalogue: new Map([
    [
      'SKU-1',
      { description: 'מזגן קטלוג', unit: "יח'", price: 999, btu: 12000 },
    ],
  ]),
};

const apartment = (type: Partial<IBoqType>): IBoqType => ({
  id: 'a',
  name: 'דירה',
  system: 'mc',
  equip: 'MC-54000',
  ...type,
});

const total = (
  type: IBoqType,
  scope: 'ac' | 'install' | 'acvent' | 'prep' = 'ac',
) => computeEstimate({ types: [type] }, scope, context).types[0].total;

describe('BOQ estimate engine', () => {
  it('prices the Hamitla 4 sketches to the engineering Excel totals', () => {
    expect(
      total(
        apartment({
          pipe: '1.9+8.3+2.8',
          duct: 'pm',
          ductSegs: '4.5+3.3',
          bends: 2,
          grS: '0.70+1.10+1.10+0.85',
          grR: '0.90+1.10+0.90',
          ga: 1,
          mamad: true,
        }),
      ),
    ).toBe(22463.4);
    expect(
      total(
        apartment({
          pipe: '3.9+8.3+9.4',
          duct: 'mr',
          grS: '0.70+0.80+0.90+1.15',
          grR: '0.90',
          ga: 2,
          mamad: true,
        }),
      ),
    ).toBe(21893.4);
    expect(
      total(
        apartment({
          pipe: '3.5+6.93+1.9',
          duct: 'pm',
          ductSegs: '1.7+5.9+1.2',
          bends: 1,
          grS: '0.70+1.25+0.75+0.75',
          grR: '0.90',
          ga: 2,
          mamad: true,
        }),
      ),
    ).toBe(22073.4);
  });

  it('sums typed expressions and ignores junk', () => {
    expect(sumExpression('1.5 + 2,3')).toBe(6.5);
    expect(sumExpression('abc')).toBe(0);
    expect(sumExpression(undefined)).toBe(0);
    expect(round2('2.346')).toBe(2.35);
  });

  it('drops equipment in install-only scope and keeps only piping in prep scope', () => {
    const type = apartment({ pipe: '10' });
    expect(total(type, 'install')).toBe(7500 + 100 + 1500);
    expect(total(type, 'prep')).toBe(1500);
  });

  it('removes lines the engineer removed and keeps manual extras in prep', () => {
    const type = apartment({
      pipe: '10',
      removed: ['IN-TH'],
      extra: [{ code: 'IN-GA', qty: 2 }],
    });
    expect(total(type)).toBe(7358.4 + 7500 + 1500 + 600);
    expect(total(type, 'prep')).toBe(1500 + 600);
  });

  it('applies the vent discount only to fans in the acvent scope', () => {
    const type = apartment({
      vent: [{ code: 'FN-250', qty: 2 }],
    });
    expect(total(type, 'acvent')).toBe(7358.4 + 7500 + 100 + 2 * 960);
    const result = computeEstimate({ types: [type] }, 'acvent', context)
      .types[0];
    expect(result.vent).toBe(1920);
    expect(result.ac).toBe(14958.4);
  });

  it('uses project price overrides, then the catalogue, and reports missing prices', () => {
    const type = apartment({
      system: 'wa',
      equip: undefined,
      units: [{ code: 'SKU-1' }, { code: 'UNKNOWN', qty: 2 }],
    });
    const result = computeEstimate(
      { types: [type], projPrices: { 'IN-WA': 1000 } },
      'ac',
      context,
    );
    const lines = result.types[0].lines;
    expect(lines.find((line) => line.code === 'SKU-1')?.priceSource).toBe(
      'catalogue',
    );
    expect(lines.find((line) => line.code === 'IN-WA')?.priceSource).toBe(
      'project',
    );
    expect(result.missing.map((item) => item.code)).toEqual(['UNKNOWN']);
    const open = computeEstimate(
      { types: [type], projPrices: { 'IN-WA': 1000 }, openPrice: ['UNKNOWN'] },
      'ac',
      context,
    );
    expect(open.missing).toHaveLength(0);
  });

  it('computes VRF diversity from evaporator and condenser BTU', () => {
    const type = apartment({
      system: 'vrf',
      equip: undefined,
      units: [{ code: 'EV-9', qty: 2, kind: 'נסתר' }],
      conds: [{ code: 'VR-18' }],
    });
    const result = computeEstimate({ types: [type] }, 'ac', context).types[0];
    expect(result.diversity).toBe(1);
    expect(result.lines.map((line) => line.code)).toEqual(
      expect.arrayContaining(['TH-01', 'IN-VM', 'IN-VC', 'BR-01']),
    );
  });

  it('multiplies a type total by its apartment count', () => {
    const result = computeEstimate(
      { types: [apartment({ count: 3 })] },
      'ac',
      context,
    );
    expect(result.typesTotal).toBe(round2(14958.4 * 3));
  });

  it('prices smoke items by kind with the margin', () => {
    const item = (code: string) => context.smokeItems.get(code);
    expect(smokeSale(0.7, item('SM-FAN'), { code: 'SM-FAN', qty: 1 })).toBe(
      round2((10000 + 1200) / 0.7),
    );
    expect(smokeSale(0.7, item('SM-FANR'), { code: 'SM-FANR', qty: 1 })).toBe(
      round2(4750 / 0.7),
    );
    expect(smokeSale(0.7, item('SM-D125'), { code: 'SM-D125', qty: 1 })).toBe(
      round2((150 * 1.15) / 0.7),
    );
    expect(smokeSale(0.7, item('PI'), { code: 'PI', qty: 1 })).toBe(
      round2((40 * 1.15) / 0.7),
    );
    expect(smokeSale(0.7, item('LG'), { code: 'LG', qty: 1 })).toBe(
      round2(125 / 0.7),
    );
    expect(smokeSale(0.7, item('HI'), { code: 'HI', qty: 1 })).toBe(
      round2(400 / 0.7),
    );
    expect(smokeSale(0.7, item('ACP-U'), { code: 'ACP-U', qty: 1 })).toBe(
      round2(100 * 0.27 * 1.35 + 500),
    );
    expect(smokeSale(0.7, item('FIX'), { code: 'FIX', qty: 1 })).toBe(5900);
    expect(smokeSale(0.7, item('OFFER'), { code: 'OFFER', qty: 1 })).toBe(0);
    expect(
      smokeSale(0.7, item('OFFER'), { code: 'OFFER', qty: 1, net: 700 }),
    ).toBe(1000);
    expect(smokeSale(0.7, undefined, { code: 'X', qty: 1, net: 5 })).toBe(0);
  });

  it('adds the smoke section to the total and reports unpriced smoke rows', () => {
    const result = computeEstimate(
      {
        types: [apartment({})],
        smoke: {
          margin: 0.7,
          rows: [
            { code: 'FIX', qty: 2 },
            { code: 'OFFER', qty: 1 },
            { code: 'FIX', qty: 0 },
          ],
        },
      },
      'ac',
      context,
    );
    expect(result.smokeTotal).toBe(11800);
    expect(result.total).toBe(round2(14958.4 + 11800));
    expect(result.missing).toEqual([
      { typeName: 'שחרור עשן', code: 'OFFER', description: 'OFFER' },
    ]);
  });
});
