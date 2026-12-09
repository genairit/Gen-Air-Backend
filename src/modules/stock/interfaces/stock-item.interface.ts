export interface IStockItem {
  id: string;
  code: string;
  unit: string;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
  location: string;
  description: string;
  /** Decimal as a string (numeric column); null when the count is unknown. */
  quantity: string | null;
}

export type TStockItemWrite = Pick<
  IStockItem,
  'code' | 'description' | 'quantity' | 'unit' | 'location' | 'notes'
>;
