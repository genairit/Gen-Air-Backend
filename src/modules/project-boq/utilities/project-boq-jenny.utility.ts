import type {
  IProjectBoqDraftLine,
  IProjectCatalogueSource,
  IJennyCatalogueSelection,
} from '../interfaces/project-boq-jenny.interface';

import {
  MATERIAL_BASIS,
  MATERIAL_STATUS,
} from '@Modules/material/constants/material.constant';

import Decimal from 'decimal.js';
import { isObject } from '@Utilities/object.utility';
import { isFractionalMaterialCount } from './project-boq-quantity.utility';
import { PROJECT_BOQ_LIMITS, PROJECT_BOQ_QUANTITY_PATTERN } from '../constants';
import type { IMaterialBreakdown } from '@Modules/material/interfaces/material-breakdown.interface';

interface ISelectionParseResult {
  rejected: string[];
  accepted: IJennyCatalogueSelection[];
}

interface ISelectionExpansion {
  description: string;
  breakdown: IMaterialBreakdown;
  selection: IJennyCatalogueSelection;
}

const QUANTITY_DECIMALS = 8;

const isPositiveQuantity = (value: unknown): value is string =>
  typeof value === 'string' &&
  PROJECT_BOQ_QUANTITY_PATTERN.test(value) &&
  new Decimal(value).greaterThan(0);

const toSelection = (
  candidate: unknown,
  knownIds: ReadonlySet<string>,
): IJennyCatalogueSelection | null => {
  if (!isObject(candidate)) {
    return null;
  }

  const { catalogueItemId, quantity, systemTitle } = candidate;
  const isKnownItem =
    typeof catalogueItemId === 'string' && knownIds.has(catalogueItemId);

  if (!isKnownItem || !isPositiveQuantity(quantity)) {
    return null;
  }

  const title = typeof systemTitle === 'string' ? systemTitle.trim() : '';

  return {
    catalogueItemId,
    quantity,
    systemTitle: title.slice(0, PROJECT_BOQ_LIMITS.MAX_SYSTEM_LENGTH) || 'כללי',
  };
};

export const parseCatalogueSelections = (
  args: Record<string, unknown>,
  knownIds: ReadonlySet<string>,
): ISelectionParseResult => {
  const items = Array.isArray(args.items) ? args.items : [];

  return items.reduce<ISelectionParseResult>(
    (result, candidate) => {
      const selection = toSelection(candidate, knownIds);

      if (!selection) {
        return {
          ...result,
          rejected: [...result.rejected, JSON.stringify(candidate)],
        };
      }

      return { ...result, accepted: [...result.accepted, selection] };
    },
    { accepted: [], rejected: [] },
  );
};

const materialQuantity = (
  selection: IJennyCatalogueSelection,
  basis: string,
  quantityPerItem: string | null,
): string | null => {
  const isFixedAmount =
    basis === MATERIAL_BASIS.FIXED && quantityPerItem !== null;

  if (!isFixedAmount) {
    return null;
  }

  return new Decimal(selection.quantity)
    .times(quantityPerItem)
    .toFixed(QUANTITY_DECIMALS);
};

export const expandSelection = ({
  selection,
  breakdown,
  description,
}: ISelectionExpansion): IProjectBoqDraftLine[] =>
  breakdown.lines
    .filter(
      (line) =>
        line.basis !== MATERIAL_BASIS.INCLUDED &&
        line.status === MATERIAL_STATUS.ACTIVE,
    )
    .map((line) => ({
      materialId: line.materialId,
      materialCode: line.code,
      materialName: line.name,
      materialUnit: line.unit,
      systemTitle: selection.systemTitle,
      componentTitle: description.slice(
        0,
        PROJECT_BOQ_LIMITS.MAX_COMPONENT_LENGTH,
      ),
      requiredQuantity: materialQuantity(
        selection,
        line.basis,
        line.quantityPerItem,
      ),
      estimatedUnitCost: line.unitCost,
      notes: line.notes.slice(0, PROJECT_BOQ_LIMITS.MAX_NOTES_LENGTH),
    }));

const draftLineKey = (line: IProjectBoqDraftLine): string =>
  JSON.stringify([line.materialId, line.systemTitle, line.componentTitle]);

const addQuantities = (
  first: string | null,
  second: string | null,
): string | null =>
  first === null || second === null
    ? null
    : new Decimal(first).plus(second).toFixed(QUANTITY_DECIMALS);

export const mergeDraftLines = (
  lines: IProjectBoqDraftLine[],
): IProjectBoqDraftLine[] => {
  const merged = lines.reduce((byKey, line) => {
    const key = draftLineKey(line);
    const existing = byKey.get(key);

    return byKey.set(
      key,
      existing
        ? {
            ...existing,
            requiredQuantity: addQuantities(
              existing.requiredQuantity,
              line.requiredQuantity,
            ),
          }
        : line,
    );
  }, new Map<string, IProjectBoqDraftLine>());

  return [...merged.values()].map((line) => {
    const { materialUnit, requiredQuantity } = line;
    const requiresReview = isFractionalMaterialCount(
      materialUnit,
      requiredQuantity,
    );
    return {
      ...line,
      requiredQuantity:
        requiredQuantity === null || requiresReview
          ? null
          : new Decimal(requiredQuantity).toFixed(),
    };
  });
};

export const describeCatalogueSources = (
  sources: IProjectCatalogueSource[],
): string =>
  JSON.stringify(
    sources.map((source) => ({
      source: source.label,
      items: source.items.map((item) => ({
        catalogueItemId: item.catalogueItemId,
        sku: item.sku,
        description: item.description,
        quantity: item.quantity,
        systemTitle: item.systemTitle,
      })),
    })),
  );
