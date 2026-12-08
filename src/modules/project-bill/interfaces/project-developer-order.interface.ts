export interface IProjectDeveloperOrder {
  id: string;
  amount: string;
  createdAt: Date;
  updatedAt: Date;
  isMain: boolean;
  projectId: string;
  notes: string | null;
  orderDate: string | null;
  reference: string | null;
}

export type TProjectDeveloperOrderWrite = Omit<
  IProjectDeveloperOrder,
  'id' | 'createdAt' | 'updatedAt'
>;

export interface IAgreedPricesRow {
  sum: string | null;
  apartmentCount: number;
  pricedApartmentCount: number;
}

export interface IAgreedPricesSummary extends Omit<IAgreedPricesRow, 'sum'> {
  sum: number;
  difference: number | null;
}

export interface IBuildingDeveloperDetails {
  profitPct: string | null;
  paymentTerms: string | null;
  tenantSheetUrl: string | null;
  tamaApartments: string | null;
  retentionTerms: string | null;
  insuranceTerms: string | null;
}

export interface IProjectDeveloperOrdersRead {
  total: number | null;
  orders: IProjectDeveloperOrder[];
  details: IBuildingDeveloperDetails;
  agreedPrices: IAgreedPricesSummary;
}
