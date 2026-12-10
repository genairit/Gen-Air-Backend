export interface IApartmentSearchHit {
  id: string;
  name: string;
  buildingId: string;
  buildingName: string;
  tenantName: string | null;
}
