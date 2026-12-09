import type {
  IBoqType,
  TBoqScope,
  IBoqEstimateData,
  IBoqEstimateResult,
} from './boq-estimate.interface';

import { BUILDING_GENERIC_ITEM_ID } from '@Modules/quotation/building-prototype/building-pricing';
import { ESTIMATE_LINE_SOURCE } from '@Modules/engineering-estimate/constants/engineering-estimate.constant';
import type { IEstimateLine } from '@Modules/engineering-estimate/interfaces/engineering-estimate.interface';

const GENERIC_SKU = '000';
const DESCRIPTION_MAX = 500;
const APARTMENTS_AREA = 'ac-apartments';
const APARTMENTS_TITLE = 'מיזוג אוויר – דירות';
const SMOKE_UNIT_FALLBACK = "יח'";

const scopeName = (type: IBoqType, scope: TBoqScope): string => {
  if (type.system === 'prep' || scope === 'prep') {
    return 'הכנה בלבד';
  }

  return scope === 'install' ? 'התקנה בלבד' : 'ביצוע מלא';
};

const units = (type: IBoqType): number =>
  (type.units ?? []).reduce((sum, unit) => sum + (Number(unit.qty) || 1), 0);

const whatIs = (type: IBoqType): string => {
  if (type.system === 'mc') {
    return type.equip ? `מיני מרכזי ${type.equip}` : 'מיני מרכזי';
  }
  if (type.system === 'prep') {
    return 'הכנה (צנרת בלבד)';
  }

  return type.system === 'vrf'
    ? `VRF · ${units(type)} מאיידים`
    : `${units(type)} מזגנים עיליים`;
};

const money = (value: number): string =>
  (Math.round(value * 100) / 100).toFixed(2);

const line = (
  areaId: string,
  areaName: string,
  description: string,
  unit: string,
  quantity: number,
  price: number,
): IEstimateLine => ({
  unit,
  areaId,
  areaName,
  sku: GENERIC_SKU,
  quantity: String(quantity),
  total: money(quantity * price),
  unitPrice: money(price),
  provenance: null,
  catalogueItemId: BUILDING_GENERIC_ITEM_ID,
  description: description.slice(0, DESCRIPTION_MAX),
  source: ESTIMATE_LINE_SOURCE.MANUAL,
});

const PUBLIC_SMOKE_GROUP = 'שחרור עשן ואוורור ציבורי';

/** The scope wording a quote from a BOQ starts with (the prototype's default note). */
export const boqCustomerNote = (result: IBoqEstimateResult): string =>
  [
    'המחירים כוללים ציוד, התקנה, צנרת גז, מפזרי אוויר, תעלות ואוורור (מפוחים) לפי התוכנית. "הכנה בלבד" כוללת צנרת גז ואוורור בלבד.',
    result.smoke.some((smoke) => smoke.group === PUBLIC_SMOKE_GROUP)
      ? ''
      : ' ללא שחרור עשן (כולל מערכות החניון), לחץ חדרי מדרגות ושרוולי הג"א.',
    '\nההצעה מבוססת על תוכניות היועץ.',
  ].join('');

/**
 * Quote lines of a priced BOQ estimate, as the prototype produces them: one line per apartment type
 * (price per apartment, quantity = number of apartments) and the building smoke section grouped by
 * its price-list group. Every line uses the generic catalogue item with the wording in the description.
 */
export const toBoqQuoteLines = (
  data: IBoqEstimateData,
  scope: TBoqScope,
  result: IBoqEstimateResult,
): IEstimateLine[] => {
  const byId = new Map(data.types.map((type) => [type.id, type]));
  const lines: IEstimateLine[] = [];
  for (const typeResult of result.types) {
    const type = byId.get(typeResult.id);
    if (!type) {
      continue;
    }
    lines.push(
      line(
        APARTMENTS_AREA,
        APARTMENTS_TITLE,
        [
          type.floor?.trim() ? `קומה ${type.floor.trim()}` : '',
          type.name,
          whatIs(type),
          scopeName(type, scope),
        ]
          .filter(Boolean)
          .join(' · '),
        'דירה',
        Math.max(1, Number(type.count) || 1),
        typeResult.ac + typeResult.vent,
      ),
    );
  }
  for (const smoke of result.smoke) {
    lines.push(
      line(
        `smoke:${smoke.group}`,
        smoke.group,
        smoke.note ? `${smoke.description} · ${smoke.note}` : smoke.description,
        smoke.unit || SMOKE_UNIT_FALLBACK,
        smoke.qty,
        smoke.price,
      ),
    );
  }

  return lines;
};
