export const SALE_TYPES = {
  PRIVATE: 'private',
  LARGE: 'large',
  CONTRACTOR: 'contractor',
  MONTHLY: 'monthly',
  INSTITUTION: 'institution',
  DESIGN: 'design',
  SERVICE: 'service',
  HEATING: 'heating',
  COMMERCIAL: 'commercial',
  BUILDING: 'building',
  BUILDING_LARGE: 'buildingLarge',
} as const;

export type SaleTypeType = (typeof SALE_TYPES)[keyof typeof SALE_TYPES];

export const SALE_TYPE_VALUES: SaleTypeType[] = Object.values(SALE_TYPES);
