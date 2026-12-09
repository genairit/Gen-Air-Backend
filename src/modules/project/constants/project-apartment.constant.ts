import type {
  IApartmentDocuments,
  IApartmentCommercialSummary,
} from '../interfaces/project.interface';

import { UpdateProjectDto } from '../dto/update-project.dto';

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
  'unitStatus',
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
  'unitStatus',
];

export const DEVELOPER_ORDER_FIELDS = [
  'developerProfitPct',
  'developerPaymentTerms',
  'developerRetentionTerms',
  'developerInsuranceTerms',
  'tenantSheetUrl',
  'tamaApartments',
] as const satisfies readonly (keyof UpdateProjectDto)[];

export const APARTMENT_REQUIRED_FIELDS: readonly (keyof UpdateProjectDto)[] = [
  'customerFloor',
  'customerApartment',
];

export const DRIVE_FILE_URL = 'https://drive.google.com/open?id=';

export const EMPTY_APARTMENT_DOCUMENTS: IApartmentDocuments = {
  plans: [],
  orders: [],
  quotations: [],
};

export const EMPTY_COMMERCIAL_SUMMARY: IApartmentCommercialSummary = {
  plan: null,
  documents: EMPTY_APARTMENT_DOCUMENTS,
  quotation: null,
  hasOrder: false,
  orderTotal: null,
};
