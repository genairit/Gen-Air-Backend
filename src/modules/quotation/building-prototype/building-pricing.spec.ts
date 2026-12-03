import type {
  IBuildingTakeoff,
  IBuildingApartment,
} from './building-takeoff.interface';

import { priceBuildingTakeoff } from './building-pricing';

const apartment: IBuildingApartment = {
  name: 'דירה טיפוסית',
  building: '',
  floor: '',
  count: 1,
  system: 'mc',
  equipment: 'EMD 65T',
  units: [],
  condensers: [],
  piping: [],
  duct: 'none',
  ductSegments: [],
  bends: 0,
  supplyGrilles: [],
  returnGrilles: [],
  filterGrilles: 0,
  shelterSupply: false,
  heatedArea: 0,
  extras: [],
  ventilation: [],
  sourceId: 'plans',
  page: 1,
  evidence: 'מפרט המיזוג',
};
const takeoff: IBuildingTakeoff = {
  scope: 'ac',
  apartments: [],
  publicLines: [],
  questions: [],
};

describe('prototype building pricing', () => {
  it.each([
    [
      22463.4,
      {
        piping: [1.9, 8.3, 2.8],
        duct: 'pm',
        ductSegments: [4.5, 3.3],
        bends: 2,
        supplyGrilles: [0.7, 1.1, 1.1, 0.85],
        returnGrilles: [0.9, 1.1, 0.9],
        filterGrilles: 1,
      },
    ],
    [
      21893.4,
      {
        piping: [3.9, 8.3, 9.4],
        duct: 'mr',
        supplyGrilles: [0.7, 0.8, 0.9, 1.15],
        returnGrilles: [0.9],
        filterGrilles: 2,
      },
    ],
    [
      22073.4,
      {
        piping: [3.5, 6.93, 1.9],
        duct: 'pm',
        ductSegments: [1.7, 5.9, 1.2],
        bends: 1,
        supplyGrilles: [0.7, 1.25, 0.75, 0.75],
        returnGrilles: [0.9],
        filterGrilles: 2,
      },
    ],
  ] satisfies [number, Partial<IBuildingApartment>][])(
    'reproduces prototype calibration total %f',
    (expected, input) => {
      const result = priceBuildingTakeoff({
        ...takeoff,
        apartments: [{ ...apartment, ...input, shelterSupply: true, count: 3 }],
      });
      expect(result.questions).toEqual([]);
      expect(result.lines).toHaveLength(1);
      expect(result.lines[0]).toMatchObject({
        quantity: '3',
        unit: 'דירה',
        unitPrice: expected.toFixed(2),
        total: (expected * 3).toFixed(2),
      });
      expect(result.lines[0].description).toContain('54,000 BTU');
    },
  );

  it('applies the public ventilation installation and margin rules', () => {
    const result = priceBuildingTakeoff({
      ...takeoff,
      scope: 'smokeonly',
      apartments: [apartment],
      publicLines: [
        {
          code: 'SM-FAN',
          quantity: 2,
          net: 1000,
          sourceId: 'offer',
          page: 1,
          evidence: 'מחיר ספק',
        },
      ],
    });
    expect(result.questions).toEqual([]);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({
      unitPrice: '3142.86',
      total: '6285.72',
    });
  });

  it('withholds an automatic priced draft if the prototype needs a supplier price', () => {
    const result = priceBuildingTakeoff({
      ...takeoff,
      scope: 'smokeonly',
      publicLines: [
        {
          code: 'SM-SD',
          quantity: 1,
          net: null,
          sourceId: 'plan',
          page: 1,
          evidence: 'מדף עשן',
        },
      ],
    });
    expect(result.lines).toEqual([]);
    expect(result.questions[0]).toContain('SM-SD');
  });
});
