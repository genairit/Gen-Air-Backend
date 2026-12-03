export type TCommercialItemKind =
  'equipment' | 'sheet_metal' | 'refrigerant_piping' | 'other';

export interface IExpectedCommercialSheet {
  number: string;
  revision: string;
}

export interface IReceivedCommercialSheet extends IExpectedCommercialSheet {
  page: number;
  sourceId: string;
  knownDimensionMetres: number | null;
  drawingDimensionMetres: number | null;
}

export interface ICommercialPriceSource {
  net: number;
  page: number;
  version: string;
  sourceId: string;
  installationCost: number;
  sellingRate: number | null;
  installationSelling: number;
  kind: 'supplier_offer' | 'price_list';
}

export interface ICommercialMeasuredLine {
  unit: string;
  floor: string;
  basis: string;
  system: string;
  circuit: string;
  revision: string;
  location: string;
  quantity: number;
  sheetNumber: string;
  description: string;
  reconciled: boolean;
  kind: TCommercialItemKind;
  catalogueReference?: string;
  priceSources: ICommercialPriceSource[];
}

export interface ICommercialOption {
  name: string;
  generalExpenses: number | null;
  lines: ICommercialMeasuredLine[];
}

export interface ICommercialTakeoff {
  questions: string[];
  inclusions: string[];
  exclusions: string[];
  manufacturer: string;
  targetMargin: number | null;
  options: ICommercialOption[];
  expectedSheets: IExpectedCommercialSheet[];
  receivedSheets: IReceivedCommercialSheet[];
}
