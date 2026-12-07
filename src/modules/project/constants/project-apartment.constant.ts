import { UpdateProjectDto } from '../dto/update-project.dto';
import type { IApartmentCommercialSummary } from '../interfaces/project.interface';

export const APARTMENT = {
  PAGE_SIZE: 25,
  NUMBER_PATTERN: /^\d+[א-ת]?$/,
  NAME_PREFIX: 'דירה',
  CODE_SEQUENCE_DIGITS: 2,
} as const;

export const APARTMENT_EDITABLE_FIELDS: readonly (keyof UpdateProjectDto)[] = [
  'apartmentOwnership',
  'apartmentCredit',
  'developerAgreedPrice',
  'customerBuilding',
  'name',
  'contacts',
  'customerId',
  'notes',
  'stageId',
  'stageNote',
  'members',
  'engineerUserId',
  'hasOwnTeam',
  'hasOwnLighting',
  'hasGeneralLightingCeilingLowering',
  'generalLightingCeilingLoweringHeight',
  'customerName',
  'customerPhone',
  'customerFloor',
  'customerApartment',
];

export const APARTMENT_ONLY_FIELDS: readonly (keyof UpdateProjectDto)[] = [
  'apartmentOwnership',
  'apartmentCredit',
  'developerAgreedPrice',
  'customerBuilding',
];

export const DEVELOPER_ORDER_FIELDS = [
  'developerProfitPct',
  'developerPaymentTerms',
  'developerRetentionTerms',
  'developerInsuranceTerms',
  'tenantSheetUrl',
] as const satisfies readonly (keyof UpdateProjectDto)[];

export const APARTMENT_REQUIRED_FIELDS: readonly (keyof UpdateProjectDto)[] = [
  'customerFloor',
  'customerApartment',
];

export const EMPTY_COMMERCIAL_SUMMARY: IApartmentCommercialSummary = {
  plan: null,
  quotation: null,
  hasOrder: false,
  orderTotal: null,
};
