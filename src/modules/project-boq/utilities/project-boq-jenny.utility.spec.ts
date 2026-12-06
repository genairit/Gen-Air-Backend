import {
  expandSelection,
  mergeDraftLines,
  parseCatalogueSelections,
} from './project-boq-jenny.utility';

import {
  MATERIAL_BASIS,
  MATERIAL_STATUS,
  type MaterialBasisType,
  type MaterialStatusType,
} from '@Modules/material/constants/material.constant';

import type { IMaterialBreakdownLine } from '@Modules/material/interfaces/material-breakdown.interface';

const breakdownLine = (
  materialId: string,
  basis: MaterialBasisType,
  quantityPerItem: string | null,
  status: MaterialStatusType = MATERIAL_STATUS.ACTIVE,
): IMaterialBreakdownLine => ({
  materialId,
  code: `${materialId}-CODE`,
  name: `${materialId} name`,
  category: 'Piping',
  specification: null,
  unit: 'm',
  status,
  basis,
  quantityPerItem,
  notes: '',
  displayOrder: 0,
  unitCost: materialId === 'pipe' ? '42.5000' : null,
});

describe('parseCatalogueSelections', () => {
  const knownIds = new Set(['item-1']);

  it('accepts known items with a positive quantity and rejects the rest', () => {
    const result = parseCatalogueSelections(
      {
        items: [
          { catalogueItemId: 'item-1', quantity: '2', systemTitle: ' קומה 1 ' },
          { catalogueItemId: 'unknown', quantity: '2', systemTitle: 'x' },
          { catalogueItemId: 'item-1', quantity: '0', systemTitle: 'x' },
          { catalogueItemId: 'item-1', quantity: 'two', systemTitle: 'x' },
        ],
      },
      knownIds,
    );
    expect(result.accepted).toEqual([
      { catalogueItemId: 'item-1', quantity: '2', systemTitle: 'קומה 1' },
    ]);
    expect(result.rejected).toHaveLength(3);
  });

  it('falls back to a general system title', () => {
    const result = parseCatalogueSelections(
      {
        items: [{ catalogueItemId: 'item-1', quantity: '1', systemTitle: '' }],
      },
      knownIds,
    );
    expect(result.accepted[0].systemTitle).toBe('כללי');
  });

  it('treats a missing items array as an empty selection', () => {
    expect(parseCatalogueSelections({}, knownIds)).toEqual({
      accepted: [],
      rejected: [],
    });
  });
});

describe('expandSelection', () => {
  const selection = {
    catalogueItemId: 'item-1',
    quantity: '3',
    systemTitle: 'קומה 1',
  };

  it('multiplies fixed materials and leaves conditional amounts for the user', () => {
    const lines = expandSelection({
      selection,
      description: 'מזגן עילי',
      breakdown: {
        catalogueItemId: 'item-1',
        revision: 1,
        lines: [
          breakdownLine('pipe', MATERIAL_BASIS.FIXED, '2.5'),
          breakdownLine('duct', MATERIAL_BASIS.PROJECT_MEASUREMENT, null),
          breakdownLine('screw', MATERIAL_BASIS.INCLUDED, '4'),
          breakdownLine(
            'old',
            MATERIAL_BASIS.FIXED,
            '1',
            MATERIAL_STATUS.INACTIVE,
          ),
        ],
      },
    });
    expect(
      lines.map((line) => [line.materialId, line.requiredQuantity]),
    ).toEqual([
      ['pipe', '7.50000000'],
      ['duct', null],
    ]);
    expect(lines[0]).toEqual(
      expect.objectContaining({
        systemTitle: 'קומה 1',
        componentTitle: 'מזגן עילי',
        estimatedUnitCost: '42.5000',
      }),
    );
    expect(lines[1]).toEqual(
      expect.objectContaining({ estimatedUnitCost: null }),
    );
  });
});

describe('mergeDraftLines', () => {
  const line = {
    notes: '',
    materialId: 'pipe',
    systemTitle: 'קומה 1',
    materialCode: 'P',
    materialName: 'Pipe',
    materialUnit: 'm',
    componentTitle: 'מזגן',
    estimatedUnitCost: null,
    requiredQuantity: '1.50000000',
  };

  it('sums the same material in the same system and component', () => {
    expect(
      mergeDraftLines([line, { ...line, requiredQuantity: '2.00000000' }]),
    ).toEqual([{ ...line, requiredQuantity: '3.5' }]);
  });

  it('checks counted quantities after merging matching contributions', () => {
    const counted = { ...line, materialUnit: 'unit', requiredQuantity: '0.5' };
    const differentSystem = {
      ...counted,
      systemTitle: 'קומה 2',
      requiredQuantity: '1.0001',
    };
    expect(mergeDraftLines([counted, counted, differentSystem])).toEqual([
      { ...counted, requiredQuantity: '1' },
      { ...differentSystem, requiredQuantity: null },
    ]);
  });

  it('keeps the quantity empty when any merged part needs a measurement', () => {
    expect(
      mergeDraftLines([line, { ...line, requiredQuantity: null }]),
    ).toEqual([{ ...line, requiredQuantity: null }]);
  });

  it('keeps different systems apart', () => {
    expect(
      mergeDraftLines([line, { ...line, systemTitle: 'קומה 2' }]),
    ).toHaveLength(2);
  });
});
