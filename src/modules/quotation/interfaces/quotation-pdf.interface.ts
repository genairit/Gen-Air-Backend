export interface IQuotationPdfLine {
  sku: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  totalPrice: string;
  /** Quantity 0 with a price: printed as "אופציה" with no line total. */
  isOption?: boolean;
  /** Developer credit or standard credit: printed in its own colour. */
  isCredit?: boolean;
  description: string;
  capacityBtu: number | null;
}
export interface IQuotationPdfSection {
  title: string;
  brand: string | null;
  floorId?: string | null;
  floorName?: string | null;
  lines: IQuotationPdfLine[];
}
