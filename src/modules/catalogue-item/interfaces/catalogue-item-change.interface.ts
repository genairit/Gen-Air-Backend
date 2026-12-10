export interface ICatalogueItemChange {
  id: string;
  sku: string;
  action: string;
  createdAt: Date;
  changes: object;
  actorName: string | null;
}
