import {
  SYSTEM_TYPE,
  SYSTEM_TYPES,
  MAX_SECTIONS,
  CATALOGUE_STATUS,
  QUOTATION_DECIMAL,
  MAX_ITEMS_PER_SECTION,
} from './constants/quotation.constant';

import {
  ARCHITECT_PLAN_ROLE_LABEL,
  type ArchitectPlanRoleType,
  ARCHITECT_PLAN_RULE_EQUIPMENT,
} from './constants/architect-plan-reader.constant';

import {
  ESTIMATE_ACCESSORY,
  isAccessoryIncluded,
  deriveEquipmentQuantities,
  ESTIMATE_DISTRIBUTION_KIND,
  ENGINEERING_QUANTITY_RULES_VERSION,
} from '@Modules/engineering-estimate/quantity-rules';

import {
  ESTIMATE_LIMITS,
  ESTIMATE_LINE_SOURCE,
} from '@Modules/engineering-estimate/constants/engineering-estimate.constant';

import type Decimal from 'decimal.js';
import { Injectable } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import { planReferenceKey } from './architect-catalogue';
import { BUILDING_GENERIC_ITEM_ID } from './building-prototype/building-pricing';
import type { IArchitectPlanAnalysis } from './interfaces/architect-plan.interface';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import type { CatalogueItem } from '@Modules/catalogue-item/entities/catalogue-item.entity';
import type { IEstimateLine } from '@Modules/engineering-estimate/interfaces/engineering-estimate.interface';

interface MeasuredItem {
  area: string;
  quantity: Decimal;
  item: CatalogueItem;
  description: string;
  evidence: Set<string>;
}

type TMeasurement = Omit<MeasuredItem, 'evidence'> & { evidence: string };

const NO_MEASURED_DISTRIBUTION = {
  shelterSupply: false,
  pipeMetresIncludingRise: 0,
  distribution: { kind: ESTIMATE_DISTRIBUTION_KIND.NONE },
} as const;

const ruleAccessories = (
  role: ArchitectPlanRoleType,
  equipment: CatalogueItem | null,
): ReturnType<typeof deriveEquipmentQuantities> =>
  deriveEquipmentQuantities({
    ...NO_MEASURED_DISTRIBUTION,
    equipment: ARCHITECT_PLAN_RULE_EQUIPMENT[role],
  }).filter(
    ({ catalogueCode }) => !isAccessoryIncluded(catalogueCode, equipment),
  );

const accumulateMeasurement = (
  measured: Map<string, MeasuredItem>,
  { area, item, description, quantity, evidence }: TMeasurement,
): void => {
  const key = JSON.stringify([area, item.sku, description]);
  const group = measured.get(key) ?? {
    area,
    item,
    description,
    quantity: new QUOTATION_DECIMAL(0),
    evidence: new Set<string>(),
  };
  group.quantity = group.quantity.plus(quantity);
  group.evidence.add(evidence);
  measured.set(key, group);
};

const compareText = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;
const maxQuantity = new QUOTATION_DECIMAL('99999999.9999');
const positivePrice = (value: string): boolean =>
  /^\d{1,12}(?:\.\d{1,4})?$/.test(value) && new QUOTATION_DECIMAL(value).gt(0);

const pricingGroup = (item: CatalogueItem): string => {
  const system =
    SYSTEM_TYPES.find((type) => type === item.systemType) ??
    SYSTEM_TYPE.GENERAL;
  return JSON.stringify([
    system,
    system === SYSTEM_TYPE.GENERAL ? null : item.brand,
  ]);
};

/** The quotation writer groups by area, system and brand. Keep each of those sections within its editor limits. */
function toSections(
  items: MeasuredItem[],
  preserveAreas: boolean,
): IEstimateLine[][] {
  const sections = new Map<string, IEstimateLine[]>();
  const counts = new Map<string, number>();
  for (const { area, item, description, quantity, evidence } of items) {
    const system = pricingGroup(item);
    const key = JSON.stringify([preserveAreas ? area : null, system]);
    const count = counts.get(key) ?? 0;
    counts.set(key, count + 1);
    const page = Math.floor(count / MAX_ITEMS_PER_SECTION) + 1;
    const areaId = JSON.stringify([key, page]);
    const lines = sections.get(areaId) ?? [];
    const name = preserveAreas ? area : 'כמויות לפי תוכניות';
    lines.push({
      areaId,
      areaName: page === 1 ? name : `${name} · ${page}`,
      sku: item.sku,
      unit: item.unit,
      catalogueItemId: item.id,
      description,
      quantity: quantity.toFixed(4),
      unitPrice: item.price,
      total: quantity.times(item.price).toFixed(2),
      source: ESTIMATE_LINE_SOURCE.RULE,
      provenance: [...evidence].sort(compareText).join('\n'),
    });
    sections.set(areaId, lines);
  }
  return [...sections.values()];
}

@Injectable()
export class ArchitectPlanPricingService {
  constructor(private readonly catalogue: CatalogueItemService) {}

  async catalogueForReferences(
    references: string[],
    transaction: Transaction,
  ): Promise<ReadonlyMap<string, CatalogueItem | null>> {
    const skus = [...new Set(references.map(planReferenceKey).filter(Boolean))];
    const active = skus.length
      ? await this.catalogue.getActiveByPlanReferences(skus, transaction)
      : [];
    const bySku = new Map<string, CatalogueItem | null>();
    const byPlanKey = new Map<string, CatalogueItem | null>();
    const byDescription = new Map<string, CatalogueItem | null>();
    for (const item of active) {
      if (item.status === CATALOGUE_STATUS.ACTIVE && !item.deletedAt) {
        // An ambiguous code cannot select a price, even when two active rows happen to agree.
        bySku.set(item.sku, bySku.has(item.sku) ? null : item);
        const key = planReferenceKey(item.sku);
        byPlanKey.set(key, byPlanKey.has(key) ? null : item);
        const description = planReferenceKey(item.description);
        byDescription.set(
          description,
          byDescription.has(description) ? null : item,
        );
      }
    }
    return new Map(
      references
        .map((sku): [string, CatalogueItem | null | undefined] => {
          const key = planReferenceKey(sku);
          const item = bySku.has(sku)
            ? bySku.get(sku)
            : byPlanKey.has(key)
              ? byPlanKey.get(key)
              : byDescription.get(key);
          return [sku, item];
        })
        .filter(
          (entry): entry is [string, CatalogueItem | null] =>
            entry[1] !== undefined,
        ),
    );
  }

  async price(
    analysis: IArchitectPlanAnalysis,
    transaction: Transaction,
  ): Promise<{ lines: IEstimateLine[]; questions: string[] }> {
    const questions = new Set(
      analysis.questions.map((question) => question.trim()).filter(Boolean),
    );
    const catalogue = await this.catalogueForReferences(
      analysis.areas.flatMap((area) =>
        area.lines.map((line) => line.sku.trim()).filter(Boolean),
      ),
      transaction,
    );
    const accessories = new Map(
      (
        await this.catalogue.getActiveBySkus(
          Object.values(ESTIMATE_ACCESSORY),
          transaction,
        )
      ).map((item) => [item.sku, item]),
    );
    const generic =
      (
        await this.catalogue.getByIds([BUILDING_GENERIC_ITEM_ID], transaction)
      ).find((item) => item.id === BUILDING_GENERIC_ITEM_ID) ?? null;
    const citations = new Map<string, string>();
    const measured = new Map<string, MeasuredItem>();
    for (const area of analysis.areas) {
      const name = area.name.trim();
      if (
        !name ||
        !Number.isSafeInteger(area.repeatCount) ||
        area.repeatCount < 1 ||
        area.repeatCount > ESTIMATE_LIMITS.MAX_REPEATS
      ) {
        questions.add(
          `יש לאמת את שם האזור ומספר החזרות: ${name || 'אזור ללא שם'}`,
        );
        continue;
      }
      for (const line of area.lines) {
        const sku = line.sku.trim();
        const label = ARCHITECT_PLAN_ROLE_LABEL[line.role];
        const unmatchedName = [label, sku].filter(Boolean).join(' ');
        const reference = sku || line.description.trim() || label;
        const evidence = line.evidence.trim();
        if (
          !evidence ||
          !Number.isFinite(line.quantity) ||
          line.quantity <= 0 ||
          new QUOTATION_DECIMAL(line.quantity).decimalPlaces() > 4
        ) {
          questions.add(
            `${name}: יש לאמת את הכמות והאסמכתה עבור ${reference} (${evidence || 'ללא אסמכתה'})`,
          );
          continue;
        }
        const matched = sku ? catalogue.get(sku) : null;
        const priced = matched && positivePrice(matched.price) ? matched : null;
        const item = priced ?? generic;
        if (!item) {
          questions.add(
            `${name}: נדרש מק״ט פעיל וחד־משמעי עם מחיר חיובי עבור ${reference} (${evidence})`,
          );
          continue;
        }
        if (!priced) {
          questions.add(
            `${name}: ${unmatchedName} לא זוהה בקטלוג עם מחיר. נוסף כפריט כללי במחיר 0 ויש לבחור מק״ט (${evidence})`,
          );
        }
        const quantity = new QUOTATION_DECIMAL(line.quantity);
        const citation = JSON.stringify([
          name.toLowerCase(),
          item.sku,
          reference,
          line.sourceId,
          line.page,
          evidence.toLowerCase().replace(/\s+/g, ' '),
        ]);
        const measuredQuantity = quantity.times(area.repeatCount);
        const existingQuantity = citations.get(citation);
        if (existingQuantity !== undefined) {
          if (existingQuantity !== measuredQuantity.toFixed()) {
            questions.add(
              `${name}: נמצאו כמויות סותרות עבור ${reference} באותה אסמכתה (${evidence})`,
            );
          }
          continue;
        }
        citations.set(citation, measuredQuantity.toFixed());
        const description =
          priced?.description ??
          `${unmatchedName} · ${line.description.trim()} · יש לבחור דגם`;
        accumulateMeasurement(measured, {
          area: name,
          item,
          description,
          quantity: measuredQuantity,
          evidence: `${name} · ${evidence} (${quantity.toFixed()} × ${area.repeatCount})`,
        });
        for (const accessory of ruleAccessories(line.role, priced)) {
          const accessoryItem = accessories.get(accessory.catalogueCode);
          if (!accessoryItem || !positivePrice(accessoryItem.price)) {
            questions.add(
              `${name}: חסר מחיר חיובי בקטלוג לאביזר ${accessory.catalogueCode}`,
            );
            continue;
          }
          accumulateMeasurement(measured, {
            area: name,
            item: accessoryItem,
            description: accessoryItem.description,
            quantity: measuredQuantity.times(accessory.quantity),
            evidence: `${name} · כללי כמויות ${ENGINEERING_QUANTITY_RULES_VERSION}: ${accessory.catalogueCode} עבור ${description} (${evidence})`,
          });
        }
      }
    }
    const valid = [...measured.values()]
      .filter((entry) => {
        if (entry.quantity.lte(maxQuantity)) return true;
        questions.add(
          `${entry.area}: הכמות המצטברת של ${entry.item.sku} חורגת ממגבלת שורת הצעה`,
        );
        return false;
      })
      .sort(
        (a, b) =>
          compareText(a.area, b.area) ||
          compareText(a.item.sku, b.item.sku) ||
          compareText(a.description, b.description),
      );
    if (!valid.length && !questions.size)
      questions.add('לא זוהו כמויות מתועדות וניתנות לתמחור בתוכניות.');
    let sections = toSections(valid, true);
    if (sections.length > MAX_SECTIONS) sections = toSections(valid, false);
    if (sections.length > MAX_SECTIONS) {
      questions.add(
        'הכמויות חורגות ממספר הסעיפים הנתמך בהצעה אחת. נדרשת חלוקה להצעות.',
      );
      return { lines: [], questions: [...questions] };
    }
    return { lines: sections.flat(), questions: [...questions] };
  }
}
