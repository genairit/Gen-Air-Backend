import { SYSTEM_TYPE, SYSTEM_TYPES } from './constants/quotation.constant';
import type { ICatalogueItem } from '@Modules/catalogue-item/interfaces/catalogue-item.interface';

export type TArchitectCatalogueItem = Pick<
  ICatalogueItem,
  'id' | 'sku' | 'description' | 'unit' | 'price' | 'capacityBtu'
> &
  Partial<Pick<ICatalogueItem, 'brand' | 'systemType'>>;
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
    if (['מ', 'מא', 'מטר', 'מטרים', 'מט', 'm', 'lm'].includes(key)) return 'm';
    if (['מר', 'מטררבוע', 'm²', 'm2'].includes(key)) return 'm2';
    if (['קומפ', 'קומפלט', 'lot', 'lumpsum'].includes(key)) return 'lot';
    return key;
  };
  return unitKey(left) === unitKey(right);
}

export function architectQuoteSection(
  area: string,
  item?: Pick<TArchitectCatalogueItem, 'brand' | 'systemType'>,
) {
  const systemType =
    SYSTEM_TYPES.find((type) => type === item?.systemType) ??
    SYSTEM_TYPE.GENERAL;
  const brand =
    systemType === SYSTEM_TYPE.GENERAL ? null : (item?.brand ?? null);
  return { systemType, brand, key: JSON.stringify([area, brand, systemType]) };
}
