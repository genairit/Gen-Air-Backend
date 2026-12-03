import {
  BUILDING_RULES,
  BUILDING_MODEL_MAP,
  BUILDING_PRICE_LIST,
  BUILDING_PUBLIC_PRICES,
} from './prototype-defaults';

import {
  catalogueUnitsMatch,
  type TArchitectCatalogue,
  type TArchitectCatalogueItem,
} from '../architect-catalogue';

import type {
  TBuildingScope,
  IBuildingTakeoff,
  IBuildingApartment,
  IBuildingPublicLine,
} from './building-takeoff.interface';

import type { IEstimateLine } from '@Modules/engineering-estimate/interfaces/engineering-estimate.interface';

const round = (value: number): number => Math.round(value * 100) / 100;
const sum = (values: number[]): number =>
  values.reduce((total, value) => total + value, 0);
const normalize = (value: string): string =>
  value.toLowerCase().replace(/["'״׳\-\s.,/\\()]/g, '');
const defaultPrices = new Map(BUILDING_PRICE_LIST.map((row) => [row[0], row]));
const publicPrices = new Map(
  BUILDING_PUBLIC_PRICES.map((row) => [row[0], row]),
);
const modelMap = new Map(
  BUILDING_MODEL_MAP.map(([from, to]) => [normalize(from), to]),
);
const GENERIC_ITEM_SKU = '000';
export const BUILDING_GENERIC_ITEM_ID = '3040587e-87e8-59ba-af32-5dd19177ede9';

function apartmentLines(t: IBuildingApartment, scope: TBuildingScope) {
  const lines: {
    code: string;
    quantity: number;
    discount: number;
    manual: boolean;
  }[] = [];
  const add = (
    code: string,
    quantity: number,
    discount = 0,
    manual = false,
  ): void => {
    if (quantity)
      lines.push({ code, quantity: round(quantity), discount, manual });
  };

  if (t.system === 'mc') {
    if (t.equipment)
      add(modelMap.get(normalize(t.equipment)) ?? t.equipment, 1);
    add('IN-MC', 1);
    add('IN-TH', 1);
  }
  if (t.system === 'wa') {
    for (const unit of t.units) {
      add(unit.code, unit.quantity);
      add('IN-WA', unit.quantity);
    }
  }
  if (t.system === 'vrf') {
    for (const unit of t.units) {
      add(unit.code, unit.quantity);
      if (unit.kind === 'wall') {
        add('RC-01', unit.quantity);
        add('IN-VW', unit.quantity);
      } else {
        add('TH-01', unit.quantity);
        add('IN-TH', unit.quantity);
        add(
          unit.kind === 'cassette' || unit.kind === 'low-pressure'
            ? 'IN-VL'
            : 'IN-VM',
          unit.quantity,
        );
      }
    }
    for (const unit of t.condensers) {
      add(unit.code, unit.quantity);
      add('IN-VC', unit.quantity);
      add('BR-01', unit.quantity);
    }
  }

  add('IN-PI', Math.ceil(sum(t.piping) - 1e-9));
  if (t.system !== 'prep') {
    if (t.duct === 'mr') add('DU-MR', 1);
    if (t.duct === 'pm') {
      const duct =
        (sum(t.ductSegments) + t.bends * BUILDING_RULES.bendMeters) *
        (1 + BUILDING_RULES.ductSpare / 100);
      add('DU-PM', Math.ceil(duct - 1e-9));
    }
    add('IN-GR', sum(t.supplyGrilles));
    add('IN-GR', sum(t.returnGrilles));
    add('IN-GA', t.filterGrilles);
    if (t.shelterSupply) add('IN-GM', 2);
  }
  if (scope === 'heat' && t.heatedArea) {
    add('HT-KIT', 1);
    add('HT-FL', t.heatedArea);
  }
  if (scope === 'acvent') {
    for (const fan of t.ventilation) {
      add(
        fan.code,
        fan.quantity,
        fan.code.startsWith('FN-') ? BUILDING_RULES.ventDisc / 100 : 0,
      );
    }
  }
  for (const item of t.extras) add(item.code, item.quantity, 0, true);

  return lines.filter((line) => {
    if (
      scope === 'install' &&
      (defaultPrices.get(line.code)?.[4] ?? 'ציוד') === 'ציוד'
    )
      return false;
    if (scope === 'prep' || t.system === 'prep')
      return line.code === 'IN-PI' || line.manual;
    return true;
  });
}

function publicSale(
  row: IBuildingPublicLine,
  defaults: NonNullable<ReturnType<typeof publicPrices.get>>,
): number {
  const [, , unit, , kind, waste] = defaults;
  const net = row.net;
  if (!net) return 0;
  const margin = 0.7;
  switch (kind) {
    case 'fixed':
      return round(net);
    case 'lg':
      return round((net * 0.125) / margin);
    case 'hisense':
      return round((net * 0.4) / margin);
    case 'acp':
      return round(net * 0.27 * 1.35 + (unit === "יח'" ? 500 : 0));
    case 'pipe':
      return round((net * 1.15) / margin);
    default: {
      const installation = kind === 'fan' ? 1200 : kind === 'fanr' ? 750 : 0;
      return round((net * (waste ? 1.15 : 1) + installation) / margin);
    }
  }
}

function quoteLine(
  description: string,
  areaName: string,
  unit: string,
  quantity: number,
  price: number,
  provenance: string,
  item?: TArchitectCatalogueItem,
): IEstimateLine {
  const unitPrice = round(price);
  return {
    sku: item?.sku ?? GENERIC_ITEM_SKU,
    unit,
    areaId: areaName,
    areaName,
    quantity: String(quantity),
    total: round(quantity * unitPrice).toFixed(2),
    unitPrice: unitPrice.toFixed(2),
    description,
    provenance,
    catalogueItemId: item?.id ?? BUILDING_GENERIC_ITEM_ID,
    source: 'rule',
  };
}

function equipmentSummary(
  t: IBuildingApartment,
  catalogue: TArchitectCatalogue,
): string {
  switch (t.system) {
    case 'mc': {
      const item = catalogue.get(
        modelMap.get(normalize(t.equipment)) ?? t.equipment,
      );
      return item?.capacityBtu
        ? `מיני מרכזי ${item.capacityBtu.toLocaleString('en-US')} BTU`
        : `מיני מרכזי ${t.equipment}`;
    }
    case 'prep':
      return 'הכנה (צנרת בלבד)';
    case 'vrf':
      return `VRF · ${sum(t.units.map((u) => u.quantity))} מאיידים`;
    case 'wa':
      return `${sum(t.units.map((u) => u.quantity))} מזגנים עיליים`;
  }
}

export function buildingCatalogueReferences(
  takeoff: IBuildingTakeoff,
): string[] {
  return [
    ...takeoff.apartments.flatMap((apartment) =>
      apartmentLines(apartment, takeoff.scope).map((line) => line.code),
    ),
    ...takeoff.publicLines.map((line) => line.code),
  ];
}

export function priceBuildingTakeoff(
  takeoff: IBuildingTakeoff,
  catalogue: TArchitectCatalogue,
): {
  lines: IEstimateLine[];
  questions: string[];
  pricedItems: Array<{
    area: string;
    item: TArchitectCatalogueItem;
    quantity: number;
    rate: number;
  }>;
} {
  const questions = new Set(takeoff.questions);
  const lines: IEstimateLine[] = [];
  const pricedItems: ReturnType<typeof priceBuildingTakeoff>['pricedItems'] =
    [];
  const { scope } = takeoff;
  const apart = scope === 'smokeonly' ? [] : takeoff.apartments;
  const seen = new Set<string>();
  for (const type of apart) {
    const key = JSON.stringify([
      normalize(type.building),
      normalize(type.floor),
      normalize(type.name),
    ]);
    if (seen.has(key)) {
      questions.add(
        `${type.name}: נמצא טיפוס כפול. יש לאמת את מספר הדירות והיקף העבודה.`,
      );
      continue;
    }
    seen.add(key);
    const full = scope !== 'prep' && scope !== 'install';
    if (
      full &&
      ((type.system === 'mc' && !type.equipment) ||
        ((type.system === 'wa' || type.system === 'vrf') && !type.units.length))
    ) {
      questions.add(`${type.name}: חסר זיהוי של דגמי המיזוג בתוכנית.`);
    }
    if (full && type.system === 'vrf' && !type.condensers.length) {
      questions.add(`${type.name}: חסר זיהוי של מעבה VRF בתוכנית.`);
    }
    const details = apartmentLines(type, scope);
    const categoryTotals = { ac: 0, ventilation: 0 };
    for (const row of details) {
      const item = catalogue.get(row.code);
      const expectedUnit =
        defaultPrices.get(row.code)?.[2] ?? (row.manual ? item?.unit : "יח'");

      if (
        !item ||
        (expectedUnit && !catalogueUnitsMatch(item.unit, expectedUnit)) ||
        !(Number(item.price) > 0)
      ) {
        questions.add(
          `${type.name}: נדרש פריט קטלוג פעיל וחד־משמעי עם מחיר ויחידה מתאימים עבור ${row.code}.`,
        );
        continue;
      }
      const rate = row.discount
        ? round(Number(item.price) * (1 - row.discount))
        : Number(item.price);
      const category = /^(FN-|FD-|DU-EX)/.test(row.code) ? 'ventilation' : 'ac';
      categoryTotals[category] += row.quantity * rate;
      pricedItems.push({
        area: type.name,
        item: {
          id: item.id,
          sku: item.sku,
          description: item.description,
          unit: item.unit,
          price: item.price,
          capacityBtu: item.capacityBtu,
        },
        quantity: row.quantity,
        rate,
      });
    }
    const subtotal = round(
      round(categoryTotals.ac) + round(categoryTotals.ventilation),
    );
    if (!subtotal) continue;
    const scopeName =
      type.system === 'prep' || scope === 'prep'
        ? 'הכנה בלבד'
        : scope === 'install'
          ? 'התקנה בלבד'
          : 'ביצוע מלא';
    const description = [
      type.floor ? `קומה ${type.floor}` : '',
      type.name,
      equipmentSummary(type, catalogue),
      scopeName,
    ]
      .filter(Boolean)
      .join(' · ');
    lines.push(
      quoteLine(
        description,
        'מיזוג אוויר – דירות',
        'דירה',
        type.count,
        subtotal,
        type.evidence,
      ),
    );
  }

  if (
    (scope === 'smoke' || scope === 'smokeonly') &&
    !takeoff.publicLines.some((row) => row.code.startsWith('SM-'))
  ) {
    questions.add('ההיקף כולל שחרור עשן. חסרות הכמויות לשחרור עשן בתוכניות.');
  }
  const publicSeen = new Set<string>();
  for (const row of takeoff.publicLines) {
    const signature = JSON.stringify([
      row.code,
      row.sourceId,
      row.page,
      row.evidence,
    ]);
    if (publicSeen.has(signature)) {
      questions.add(`${row.code}: נמצא סעיף ציבורי כפול באותה אסמכתה.`);
      continue;
    }
    publicSeen.add(signature);
    const defaults = publicPrices.get(row.code);
    const item = catalogue.get(row.code);
    const price =
      row.net !== null && defaults
        ? publicSale(row, defaults)
        : Number(item?.price ?? 0);
    if (
      !defaults ||
      !item ||
      !catalogueUnitsMatch(item.unit, defaults[2]) ||
      !(price > 0)
    ) {
      questions.add(
        `${row.code}: נדרש פריט קטלוג פעיל עם יחידה מתאימה ומחיר קטלוג או מחיר ספק.`,
      );
      continue;
    }
    lines.push(
      quoteLine(
        defaults[1],
        defaults[6],
        defaults[2],
        row.quantity,
        price,
        row.evidence,
        item,
      ),
    );
  }
  if (!lines.length && !questions.size)
    questions.add('לא נמצאו בתוכניות כמויות לתמחור לפי כללי הבניין.');
  return {
    lines: questions.size ? [] : lines,
    questions: [...questions],
    pricedItems,
  };
}
