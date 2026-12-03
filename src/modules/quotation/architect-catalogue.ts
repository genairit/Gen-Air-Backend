import type { ICatalogueItem } from '@Modules/catalogue-item/interfaces/catalogue-item.interface';

export type TArchitectCatalogueItem = Pick<
  ICatalogueItem,
  'id' | 'sku' | 'description' | 'unit' | 'price' | 'capacityBtu'
>;
export type TArchitectCatalogue = ReadonlyMap<
  string,
  TArchitectCatalogueItem | null
>;

export const planReferenceKey = (value: string): string =>
  value.toUpperCase().replace(/[\s-]/g, '');

export function catalogueUnitsMatch(left: string, right: string): boolean {
  const unitKey = (unit: string): string => {
    const key = unit
      .trim()
      .toLowerCase()
      .replace(/[\s"'״׳.]/g, '');
    if (['יח', 'יחידה', 'יחידות', 'ea', 'each', 'unit', 'pcs'].includes(key))
      return 'each';
    if (['מא', 'מטר', 'מטרים', 'מט', 'm', 'lm'].includes(key)) return 'm';
    if (['מר', 'מטררבוע', 'm²', 'm2'].includes(key)) return 'm2';
    return key;
  };
  return unitKey(left) === unitKey(right);
}
