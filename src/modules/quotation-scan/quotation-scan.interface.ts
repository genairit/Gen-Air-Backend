export interface IScannedCatalogueMatch {
  id: string;
  sku: string;
  unit: string;
  price: string;
  description: string;
}

export interface IScannedItem {
  code: string;
  unit: string;
  price: number;
  quantity: number;
  isSection: boolean;
  description: string;
  /** An exact SKU match in the price list. */
  match: IScannedCatalogueMatch | null;
  /** A price-list item found by description; the person must confirm it. */
  suggestion: IScannedCatalogueMatch | null;
}

export interface IScannedQuotation {
  date: string;
  notes: string;
  number: string;
  company: string;
  project: string;
  discount: string;
  items: IScannedItem[];
  client: { name: string; phone: string; email: string; address: string };
}

export type TScannedDraft = Omit<IScannedQuotation, 'items'> & {
  items: Omit<IScannedItem, 'match' | 'suggestion'>[];
};
