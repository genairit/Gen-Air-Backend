import {
  catalogueUnitsMatch,
  architectQuoteSection,
  type TArchitectCatalogue,
  type TArchitectCatalogueItem,
} from '../architect-catalogue';

import type {
  ICommercialOption,
  ICommercialTakeoff,
  ICommercialPriceSource,
  ICommercialMeasuredLine,
} from './commercial-takeoff.interface';

import {
  MAX_SECTIONS,
  MAX_ITEMS_PER_SECTION,
} from '../constants/quotation.constant';

import Decimal from 'decimal.js';
import { BUILDING_GENERIC_ITEM_ID } from '../building-prototype/building-pricing';
import type { IEstimateLine } from '@Modules/engineering-estimate/interfaces/engineering-estimate.interface';

const DEFAULT_MINIMUM_MARGIN = 0.3;
const EQUIPMENT_COST_SHARE = 0.65;
const ALLOWANCE_MULTIPLIER = 1.15;
const PRICE_SCALE = 2;

const normalize = (text: string): string => text.trim().toUpperCase();
const sheetKey = (number: string, revision: string): string =>
  JSON.stringify([normalize(number), normalize(revision)]);

export interface ICommercialCostLine {
  unitCost: string;
  unitSale: string;
  totalCost: string;
  totalSale: string;
  adjustedNet: string;
  source: ICommercialPriceSource;
  measured: ICommercialMeasuredLine;
  catalogueItem?: {
    id: string;
    sku: string;
    unit: string;
    catalogueSale: boolean;
  };
}

export interface ICommercialPricedOption {
  name: string;
  totalCost: string;
  totalSale: string;
  grossMargin: string | null;
  quoteLines: IEstimateLine[];
  costLines: ICommercialCostLine[];
}

function verifySheets(
  takeoff: ICommercialTakeoff,
  blockers: Set<string>,
): Set<string> {
  const verified = new Set<string>();
  const received = new Map<string, typeof takeoff.receivedSheets>();
  for (const sheet of takeoff.receivedSheets) {
    const key = sheetKey(sheet.number, sheet.revision);
    received.set(key, [...(received.get(key) ?? []), sheet]);
  }
  if (!takeoff.expectedSheets.length)
    blockers.add('חסר אינדקס גיליונות או רשימת תוכניות צפויה.');
  for (const sheet of takeoff.receivedSheets) {
    if (!sheet.number.trim()) {
      blockers.add(
        `לא נמצא מספר גיליון מודפס בעמוד ${sheet.page} של קובץ ${sheet.sourceId}.`,
      );
    }
  }
  for (const expected of takeoff.expectedSheets) {
    const key = sheetKey(expected.number, expected.revision);
    const matches = expected.revision.trim()
      ? (received.get(key) ?? [])
      : takeoff.receivedSheets.filter(
          (sheet) =>
            sheetKey(sheet.number, '') === sheetKey(expected.number, ''),
        );
    const name = expected.revision
      ? `${expected.number} · מהדורה ${expected.revision}`
      : expected.number;
    if (matches.length !== 1) {
      blockers.add(
        matches.length
          ? `נמצאו כמה עותקים של גיליון ${name}.`
          : `חסר גיליון ${name}.`,
      );
      continue;
    }
    const sheet = matches[0];
    if (
      !sheet.knownDimensionMetres ||
      !sheet.drawingDimensionMetres ||
      !new Decimal(sheet.knownDimensionMetres).eq(sheet.drawingDimensionMetres)
    ) {
      blockers.add(`לא ניתן לאמת את קנה המידה בגיליון ${name}.`);
      continue;
    }
    verified.add(sheetKey(sheet.number, sheet.revision));
  }
  return verified;
}

function selectSource(
  matches: ICommercialPriceSource[],
): ICommercialPriceSource | undefined {
  const supplierOffers = matches.filter(
    (source) => source.kind === 'supplier_offer',
  );
  const applicable = supplierOffers.length ? supplierOffers : matches;
  return applicable.length === 1 ? applicable[0] : undefined;
}

function priceLine(
  line: ICommercialMeasuredLine,
  source: ICommercialPriceSource,
  item: TArchitectCatalogueItem | undefined,
): ICommercialCostLine {
  const allowance =
    line.kind === 'sheet_metal' || line.kind === 'refrigerant_piping';
  const adjustedNet = new Decimal(source.net).times(
    allowance ? ALLOWANCE_MULTIPLIER : 1,
  );
  const unitCost = adjustedNet.plus(source.installationCost);
  const saleForSupply =
    line.kind === 'equipment'
      ? adjustedNet.div(EQUIPMENT_COST_SHARE)
      : new Decimal(source.sellingRate ?? 0);
  const catalogueSale = Boolean(
    item &&
    line.kind !== 'equipment' &&
    source.kind === 'price_list' &&
    Number(item.price) > 0,
  );
  const unitSale = (
    catalogueSale && item
      ? new Decimal(item.price)
      : saleForSupply.plus(source.installationSelling)
  ).toDecimalPlaces(PRICE_SCALE);
  return {
    measured: line,
    ...(item
      ? {
          catalogueItem: {
            id: item.id,
            sku: item.sku,
            unit: item.unit,
            catalogueSale,
          },
        }
      : {}),
    source,
    adjustedNet: adjustedNet.toFixed(6),
    unitCost: unitCost.toFixed(4),
    unitSale: unitSale.toFixed(PRICE_SCALE),
    totalCost: unitCost.times(line.quantity).toFixed(PRICE_SCALE),
    totalSale: unitSale.times(line.quantity).toFixed(PRICE_SCALE),
  };
}

function caseLine(row: ICommercialCostLine): IEstimateLine {
  const { measured: line, source } = row;
  const area = [line.system, line.floor && `קומה ${line.floor}`]
    .filter(Boolean)
    .join(' · ');
  return {
    sku: row.catalogueItem?.sku ?? '000',
    catalogueItemId: row.catalogueItem?.id ?? BUILDING_GENERIC_ITEM_ID,
    unit: row.catalogueItem?.unit ?? line.unit,
    quantity: String(line.quantity),
    areaId: area,
    areaName: area,
    description: [line.description, line.circuit && `מעגל ${line.circuit}`]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 1000),
    unitPrice: row.unitSale,
    total: row.totalSale,
    source: 'rule',
    provenance: [
      line.sheetNumber,
      line.revision,
      line.location,
      line.basis,
      source.version,
    ].join(' · '),
  };
}

function priceOption(
  option: ICommercialOption,
  sheets: Set<string>,
  target: number,
  blockers: Set<string>,
  catalogue: TArchitectCatalogue,
): ICommercialPricedOption {
  const costLines: ICommercialCostLine[] = [];
  const seen = new Set<string>();
  if (option.generalExpenses === null)
    blockers.add(`${option.name}: חסרות הוצאות כלליות.`);
  if (!option.lines.length)
    blockers.add(`${option.name}: לא נמצאו כמויות לתמחור.`);
  for (const line of option.lines) {
    const name = `${option.name} · ${line.description}`;
    const key = JSON.stringify([
      sheetKey(line.sheetNumber, line.revision),
      line.location,
      line.system,
      line.circuit,
      line.description,
    ]);
    if (seen.has(key)) {
      blockers.add(`${name}: נמדד סעיף כפול באותה אסמכתה.`);
      continue;
    }
    seen.add(key);
    if (
      !sheets.has(sheetKey(line.sheetNumber, line.revision)) ||
      !line.reconciled
    ) {
      blockers.add(
        `${name}: הכמות לא אומתה מול גיליון ${line.sheetNumber} והטבלאות.`,
      );
      continue;
    }
    if (line.kind === 'refrigerant_piping' && !line.circuit.trim()) {
      blockers.add(`${name}: חסר מזהה מעגל לצנרת הגז.`);
      continue;
    }
    const reference = line.catalogueReference?.trim() || line.description;
    const item = catalogue.get(reference);
    if (
      (line.catalogueReference?.trim() && !item) ||
      item === null ||
      (item && !catalogueUnitsMatch(item.unit, line.unit))
    ) {
      blockers.add(
        `${name}: יש לאמת את המק״ט ויחידת המידה בקטלוג (${reference}).`,
      );
      continue;
    }
    const price = selectSource(line.priceSources);
    const hasCatalogueRate =
      price?.kind === 'price_list' && item && Number(item.price) > 0;
    if (
      !price ||
      (line.kind !== 'equipment' &&
        price.sellingRate === null &&
        !hasCatalogueRate)
    ) {
      blockers.add(`${name}: חסר מחיר מאומת או שנמצאו מקורות מחיר סותרים.`);
      continue;
    }
    costLines.push(priceLine(line, price, item));
  }
  const cost = costLines.reduce(
    (total, row) => total.plus(row.totalCost),
    new Decimal(option.generalExpenses ?? 0),
  );
  const sale = costLines.reduce(
    (total, row) => total.plus(row.totalSale),
    new Decimal(0),
  );
  const margin = sale.gt(0) ? sale.minus(cost).div(sale) : null;
  if (!margin && costLines.length)
    blockers.add(`${option.name}: מחיר המכירה הכולל חייב להיות חיובי.`);
  if (margin && margin.lt(target)) {
    blockers.add(
      `${option.name}: הרווח הגולמי נמוך מהיעד. פרטי הבדיקה מופיעים בגיליון התמחור הפנימי.`,
    );
  }
  const quoteLines = packagePiping(costLines);
  const itemsById = new Map(
    [...catalogue.values()].flatMap((item) =>
      item ? [[item.id, item] as const] : [],
    ),
  );
  const areaCounts = new Map<string, number>();
  const sectionKey = (line: IEstimateLine): string =>
    architectQuoteSection(
      line.areaId,
      itemsById.get(line.catalogueItemId ?? ''),
    ).key;
  for (const line of quoteLines) {
    const key = sectionKey(line);
    const count = (areaCounts.get(key) ?? 0) + 1;
    areaCounts.set(key, count);
    const section = Math.ceil(count / MAX_ITEMS_PER_SECTION);
    if (section > 1) {
      line.areaId = JSON.stringify([line.areaId, section]);
      line.areaName = `${line.areaName} · ${section}`;
    }
  }
  const sections = new Set(quoteLines.map(sectionKey));
  if (sections.size > MAX_SECTIONS)
    blockers.add(`${option.name}: מספר הסעיפים חורג ממגבלת הצעת המחיר.`);

  return {
    name: option.name,
    costLines,
    quoteLines,
    totalCost: cost.toFixed(PRICE_SCALE),
    totalSale: sale.toFixed(PRICE_SCALE),
    grossMargin: margin?.times(100).toFixed(2) ?? null,
  };
}

function packagePiping(rows: ICommercialCostLine[]): IEstimateLine[] {
  const packages = new Map<string, IEstimateLine>();
  const lines: IEstimateLine[] = [];
  for (const row of rows) {
    const line = caseLine(row);
    if (row.measured.kind !== 'refrigerant_piping') {
      lines.push(line);
      continue;
    }
    const circuit = row.measured.circuit;
    const key = JSON.stringify([row.measured.system, circuit]);
    const current = packages.get(key);
    if (current) {
      current.unitPrice = new Decimal(current.unitPrice ?? 0)
        .plus(row.totalSale)
        .toFixed(PRICE_SCALE);
      current.total = current.unitPrice;
      current.provenance = [current.provenance, line.provenance].join('\n');
      continue;
    }
    const bundle = {
      ...line,
      sku: '000',
      catalogueItemId: BUILDING_GENERIC_ITEM_ID,
      unit: 'קומפלט',
      quantity: '1',
      unitPrice: row.totalSale,
      description: `צנרת גז קומפלט · מעגל ${circuit}`,
    };
    packages.set(key, bundle);
    lines.push(bundle);
  }
  return lines;
}

export function commercialCatalogueReferences(
  takeoff: ICommercialTakeoff,
): string[] {
  return takeoff.options.flatMap((option) =>
    option.lines.map(
      (line) => line.catalogueReference?.trim() || line.description,
    ),
  );
}

export function priceCommercialTakeoff(
  takeoff: ICommercialTakeoff,
  catalogue: TArchitectCatalogue = new Map(),
) {
  const blockers = new Set(takeoff.questions);
  const sheets = verifySheets(takeoff, blockers);
  if (!takeoff.inclusions.length) blockers.add('חסר היקף עבודה כתוב.');
  if (!takeoff.options.length)
    blockers.add('לא נמצאו חלופות או סעיפים לתמחור.');
  const target = takeoff.targetMargin ?? DEFAULT_MINIMUM_MARGIN;
  const uniqueOptions = new Set(
    takeoff.options.map((option) => normalize(option.name)),
  );
  if (uniqueOptions.size !== takeoff.options.length)
    blockers.add('יש להזין שם ייחודי לכל חלופה.');
  const options = takeoff.options.map((option) =>
    priceOption(option, sheets, target, blockers, catalogue),
  );
  return { options, questions: [...blockers] };
}
