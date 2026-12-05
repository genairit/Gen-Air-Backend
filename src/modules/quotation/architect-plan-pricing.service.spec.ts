import { mock } from 'jest-mock-extended';
import type { Transaction } from 'sequelize';
import { ArchitectPlanPricingService } from './architect-plan-pricing.service';
import type { IArchitectPlanArea } from './interfaces/architect-plan.interface';
import { BUILDING_GENERIC_ITEM_ID } from './building-prototype/building-pricing';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import { CatalogueItem } from '@Modules/catalogue-item/entities/catalogue-item.entity';

const item = (sku: string, price = '10.3500', status = 'active') =>
  mock<CatalogueItem>({
    id: `id-${sku}`,
    sku,
    price,
    status,
    description: `catalogue ${sku}`,
    deletedAt: null,
    brand: '',
    unit: 'מטר',
    systemType: 'GEN',
  });

const area = (
  name: string,
  repeatCount: number,
  sku: string,
  quantity: number,
): IArchitectPlanArea => ({
  name,
  repeatCount,
  lines: [
    {
      sku,
      quantity,
      role: 'other',
      description: 'פריט',
      sourceId: 'plan',
      page: 2,
      evidence: 'קומה א, גיליון 2',
    },
  ],
});

const price = async (
  items: CatalogueItem[],
  areas: IArchitectPlanArea[],
  questions: string[] = [],
  shared: { accessories?: CatalogueItem[]; generic?: CatalogueItem } = {},
) => {
  const catalogue = mock<CatalogueItemService>();
  catalogue.getActiveByPlanReferences.mockResolvedValue(items);
  catalogue.getActiveBySkus.mockResolvedValue(shared.accessories ?? []);
  catalogue.getByIds.mockResolvedValue(shared.generic ? [shared.generic] : []);
  const transaction = mock<Transaction>();
  return new ArchitectPlanPricingService(catalogue).price(
    { areas, questions },
    transaction,
  );
};

describe(ArchitectPlanPricingService.name, () => {
  it('prices each area from live catalogue snapshots, consolidates SKU quantities and retains its drawing evidence', async () => {
    const repeated = area('טיפוס ג', 3, 'PIPE', 2.5);
    repeated.lines.push({
      sku: 'PIPE',
      role: 'other',
      description: 'צנרת',
      quantity: 0.25,
      evidence: 'גיליון 3, פיר',
      sourceId: 'plan',
      page: 3,
    });
    const analysis = [repeated, area('לובי', 1, 'PIPE', 1.005)];
    const result = await price([item('PIPE')], analysis);
    expect(result.questions).toEqual([]);
    expect(result.lines).toHaveLength(2);
    const line = result.lines.find((entry) => entry.areaName === 'טיפוס ג');
    expect(line).toMatchObject({
      sku: 'PIPE',
      source: 'rule',
      unit: 'מטר',
      quantity: '8.2500',
      total: '85.39',
      unitPrice: '10.3500',
      catalogueItemId: 'id-PIPE',
      description: 'catalogue PIPE',
    });
    expect(line?.provenance).toContain('גיליון 3, פיר');
    expect(line?.provenance).toContain('קומה א, גיליון 2');
    expect(result.lines).toEqual(
      (await price([item('PIPE')], analysis.reverse())).lines,
    );
  });

  it('preserves unresolved inputs as questions and never manufactures quantities or prices', async () => {
    const input = area('לובי', 1, 'missing', 2);
    for (const sku of [
      'zero',
      'negative',
      'duplicate',
      'archived',
      'free',
      'small',
      'silent',
      'overflow',
    ]) {
      input.lines.push({
        sku,
        role: 'other',
        description: 'פריט',
        quantity:
          sku === 'small' ? 0.00009 : sku === 'overflow' ? 100_000_000 : 1,
        sourceId: 'plan',
        page: 1,
        evidence: sku === 'silent' ? '' : 'תכנית 1',
      });
    }
    const priced = await price(
      [
        item('zero', '0'),
        item('negative', '-3'),
        item('duplicate'),
        item('duplicate'),
        item('archived', '4', 'archived'),
        item('free', 'NaN'),
        item('small'),
        item('silent'),
        item('overflow'),
      ],
      [input, area('תקרה', 0, 'zero', 2)],
      ['צריך קנ״מ', 'צריך קנ״מ'],
    );
    expect(priced.lines).toEqual([]);
    expect(
      priced.questions.filter((question) => question === 'צריך קנ״מ'),
    ).toHaveLength(1);
    for (const sku of input.lines.map((line) => line.sku))
      expect(priced.questions.some((question) => question.includes(sku))).toBe(
        true,
      );
    expect(priced.questions.some((question) => question.includes('תקרה'))).toBe(
      true,
    );
    expect((await price([], [])).questions.length).toBeGreaterThan(0);
  });

  it('matches cosmetic SKU differences only when there is one catalogue match', async () => {
    const rooms = [area('לובי', 1, 'emd-inv 65t', 2)];
    expect((await price([item('EMD INV 65T')], rooms)).lines[0]?.sku).toBe(
      'EMD INV 65T',
    );
    expect(
      (await price([item('EMD INV 65T'), item('EMD-INV65T')], rooms)).lines,
    ).toEqual([]);
  });

  it('prices a plan callout by its full description when that description is unique', async () => {
    const grille = item('DCL40/15');
    grille.description = 'גריל אספקה 40/15';
    const areas = [area('קומה 1', 1, 'גריל אספקה 40/15', 3)];
    expect((await price([grille], areas)).lines[0]).toMatchObject({
      sku: 'DCL40/15',
      quantity: '3.0000',
    });
    const duplicate = item('ALT');
    duplicate.description = grille.description;
    expect((await price([grille, duplicate], areas)).lines).toHaveLength(0);
  });

  it('ignores duplicated evidence and reports conflicting quantities from the same citation', async () => {
    const repeated = area('טיפוס ג', 3, 'PIPE', 2);
    repeated.lines.push(
      { ...repeated.lines[0] },
      { ...repeated.lines[0], quantity: 4 },
    );
    const result = await price([item('PIPE')], [repeated]);
    expect(result.lines[0]?.quantity).toBe('6.0000');
    expect(result.questions).toHaveLength(1);
  });

  it('packs large buildings within editor section limits while retaining every room and quantity', async () => {
    const areas = Array.from({ length: 251 }, (_, index) =>
      area(`room-${index}`, 1, 'PIPE', 1),
    );
    const result = await price([item('PIPE')], areas);
    const counts = new Map<string, number>();
    for (const line of result.lines)
      counts.set(line.areaId, (counts.get(line.areaId) ?? 0) + 1);
    expect([...counts.values()]).toEqual([200, 51]);
    expect(result.questions).toEqual([]);
    expect(result.lines).toHaveLength(251);
    expect(
      result.lines.some((line) => line.provenance?.includes('room-250 ·')),
    ).toBe(true);
  });

  it('keeps an unmodelled unit as a zero-priced generic line with its count and a question', async () => {
    const generic = item('000', '0');
    generic.id = BUILDING_GENERIC_ITEM_ID;
    const apartment = area('דירה 23', 1, '', 7);
    apartment.lines[0].role = 'wall';
    const result = await price([], [apartment], [], {
      generic,
      accessories: [item('RC-01', '138')],
    });
    expect(result.lines).toEqual([
      expect.objectContaining({
        sku: '000',
        quantity: '7.0000',
        unitPrice: '0',
        total: '0.00',
        catalogueItemId: BUILDING_GENERIC_ITEM_ID,
        description: 'מאייד עילי · פריט · יש לבחור דגם',
      }),
      expect.objectContaining({ sku: 'RC-01', quantity: '7.0000' }),
    ]);
    expect(result.questions).toEqual([
      expect.stringContaining('דירה 23: מאייד עילי לא זוהה בקטלוג'),
    ]);
  });

  it('asks for a catalogue item instead of drafting a line when no generic item is available', async () => {
    const apartment = area('דירה 4', 1, '', 2);
    apartment.lines[0].role = 'outdoor';
    const result = await price([], [apartment]);
    expect(result.lines).toEqual([]);
    expect(result.questions).toEqual([
      'דירה 4: נדרש מק״ט פעיל וחד־משמעי עם מחיר חיובי עבור פריט (קומה א, גיליון 2)',
    ]);
  });

  it('keeps different unmodelled units that cite the same evidence apart', async () => {
    const generic = item('000', '0');
    generic.id = BUILDING_GENERIC_ITEM_ID;
    const apartment = area('דירה 6', 1, '', 1);
    apartment.lines.push({
      ...apartment.lines[0],
      description: 'מפוח',
      quantity: 2,
    });
    const result = await price([], [apartment], [], { generic });
    expect(
      result.lines.map((line) => [line.description, line.quantity]),
    ).toEqual([
      ['פריט · מפוח · יש לבחור דגם', '2.0000'],
      ['פריט · פריט · יש לבחור דגם', '1.0000'],
    ]);
    expect(result.questions).toHaveLength(1);
  });

  it('adds rule accessories for priced units, skipping controllers the unit already includes', async () => {
    const concealed = item('FXAQ32A', '5000');
    const builtIn = item('TLM12A', '2340');
    builtIn.includesThermostat = true;
    const condenser = item('G-GMV-224WL', '16500');
    const apartment = area('דירה 31', 2, 'FXAQ32A', 3);
    apartment.lines[0].role = 'concealed';
    apartment.lines.push(
      { ...apartment.lines[0], sku: 'TLM12A', quantity: 1 },
      {
        ...apartment.lines[0],
        sku: 'G-GMV-224WL',
        role: 'vrf-outdoor',
        quantity: 1,
      },
      {
        ...apartment.lines[0],
        sku: 'G-GMV-224WL',
        role: 'outdoor',
        quantity: 1,
        page: 3,
      },
    );
    const accessories = ['TH-01', 'IN-TH', 'BR-01'].map((sku) =>
      item(sku, '100'),
    );
    const result = await price(
      [concealed, builtIn, condenser],
      [apartment],
      [],
      { accessories },
    );
    const quantities = Object.fromEntries(
      result.lines.map((line) => [line.sku, line.quantity]),
    );
    expect(quantities).toEqual({
      FXAQ32A: '6.0000',
      TLM12A: '2.0000',
      'G-GMV-224WL': '4.0000',
      'TH-01': '6.0000',
      'IN-TH': '8.0000',
      'BR-01': '2.0000',
    });
    expect(result.questions).toEqual([]);
    expect(
      result.lines.find((line) => line.sku === 'TH-01')?.provenance,
    ).toContain('FXAQ32A');
  });

  it('asks for a catalogue price when a rule accessory is missing', async () => {
    const apartment = area('דירה 5', 1, 'WALL-9', 1);
    apartment.lines[0].role = 'wall';
    const result = await price([item('WALL-9', '2000')], [apartment]);
    expect(result.lines.map((line) => line.sku)).toEqual(['WALL-9']);
    expect(result.questions).toEqual([
      'דירה 5: חסר מחיר חיובי בקטלוג לאביזר RC-01',
    ]);
  });
});
