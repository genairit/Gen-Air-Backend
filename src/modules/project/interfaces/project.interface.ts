import {
  IProjectMember,
  IProjectMemberAssignment,
} from '@Modules/project-member/interfaces/project-member.interface';

import { IProjectLighting } from './project-lighting.interface';
import { IUser } from '@Modules/user/interfaces/user.interface';
import { ICursorPage } from '@Interfaces/cursor-page.interface';
import type { ProjectPhaseType } from '../constants/project-phase.constant';
import { ICustomer } from '@Modules/customer/interfaces/customer.interface';
import { ApartmentOwnershipType } from '../constants/apartment-commercial.constant';
import { IProjectType } from '@Modules/project-type/interfaces/project-type.interface';
import { ProjectDetailFieldSetType } from '@Constants/project-detail-field-set.constant';
import { IProjectStage } from '@Modules/project-stage/interfaces/project-stage.interface';

export interface IProjectCustomerDetails {
  customerName: string | null;
  customerCity: string | null;
  customerUnit: string | null;
  customerFloor: number | null;
  customerPhone: string | null;
  customerEmail: string | null;
  customerAddress: string | null;
  customerApartment: string | null;
  customerCompanyNumber: string | null;
  customerAssociationNumber: string | null;
}

export type ProjectCustomerDetailFieldType = keyof IProjectCustomerDetails;

export interface IProjectAddress {
  address: string | null;
  addressCity: string | null;
  addressPlaceId: string | null;
}

export interface IProjectContact {
  contactName: string | null;
  contactRole: string | null;
  contactPhone: string | null;
}

export type TProjectIntake = IProjectAddress & IProjectContact;

export type TProjectIntakeInput = Partial<
  Omit<TProjectIntake, 'address' | 'addressCity'>
>;

export interface IProjectFieldSetTarget {
  isTypeChanging: boolean;
  fieldSet: ProjectDetailFieldSetType | null;
}

export interface IProjectIntakeChangeRequest extends IProjectFieldSetTarget {
  project: IProject;
  changes: TProjectIntakeInput;
}

export interface IProject
  extends IProjectCustomerDetails, TProjectIntake, IProjectLighting {
  id: string;
  code: string;
  name: string;
  stageId: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: IUser;
  createdById: string;
  notes: string | null;
  customer?: ICustomer;
  hasOwnTeam?: boolean;
  stage?: IProjectStage;
  projectTypeId: string;
  deletedAt: Date | null;
  hasOwnLighting: boolean;
  archivedAt?: Date | null;
  parentProject?: IProject;
  customerId: string | null;
  priorityId: string | null;
  /** Apartments only: one of the statuses an admin keeps in settings (free text so a renamed status keeps old values). */
  unitStatus: string | null;
  projectType?: IProjectType;
  members?: IProjectMember[];
  driveFolderLinked?: boolean;
  driveFolderId: string | null;
  /** Buildings only: apartment numbers that are TAMA 38 ("19,20,25-28"); null = not set, "אין" = none. */
  tamaApartments: string | null;
  prioritySyncedAt: Date | null;
  tenantSheetUrl: string | null;
  phase: ProjectPhaseType | null;
  isTama: boolean;
  tamaNotes: string | null;
  caseHandlerId: string | null;
  billingHandlerId: string | null;
  parentProjectId: string | null;
  apartmentCredit: string | null;
  collectionStage?: string | null;
  customerBuilding: string | null;
  collectionHandler?: string | null;
  developerProfitPct: string | null;
  linkedCustomerName?: string | null;
  developerAgreedPrice: string | null;
  sharedDocumentFileId: string | null;
  collectionFollowUpOn?: string | null;
  developerPaymentTerms: string | null;
  developerRetentionTerms: string | null;
  developerInsuranceTerms: string | null;
  apartmentOwnership: ApartmentOwnershipType | null;
}

export interface IProjectQuotationContext extends Pick<
  IProject,
  'id' | 'customerId'
> {
  parentProjectId?: string | null;
  projectType?: Pick<IProjectType, 'canHaveApartments' | 'detailFieldSet'>;
}

export interface IProjectWaitingReason {
  waitingReason: string | null;
}

export type TProjectRead = IProject & IProjectWaitingReason;

export interface IProjectFilter {
  /** true also lists archived top-level projects; otherwise they are hidden. */
  archived?: boolean;
  search: string | null;
  stageId: string | null;
  projectIds: string[] | null;
  projectTypeId: string | null;
  parentProjectId: string | null;
  phase?: ProjectPhaseType | null;
}

export type TProjectCreationAttributes = IProjectCustomerDetails &
  TProjectIntake &
  Partial<IProjectLighting> &
  Pick<
    IProject,
    'code' | 'name' | 'projectTypeId' | 'stageId' | 'createdById'
  > &
  Partial<
    Pick<
      IProject,
      | 'customerId'
      | 'driveFolderId'
      | 'driveFolderLinked'
      | 'parentProjectId'
      | 'hasOwnTeam'
      | 'hasOwnLighting'
      | 'notes'
      | 'apartmentCredit'
      | 'apartmentOwnership'
      | 'developerPaymentTerms'
      | 'developerRetentionTerms'
      | 'developerInsuranceTerms'
      | 'tenantSheetUrl'
      | 'customerBuilding'
      | 'unitStatus'
      | 'tamaApartments'
      | 'developerProfitPct'
      | 'developerAgreedPrice'
      | 'isTama'
      | 'tamaNotes'
    >
  >;

export type TProjectUpdateAttributes = Partial<IProjectLighting> &
  Partial<
    IProjectCustomerDetails &
      TProjectIntake &
      Pick<
        IProject,
        | 'name'
        | 'projectTypeId'
        | 'stageId'
        | 'customerId'
        | 'hasOwnTeam'
        | 'hasOwnLighting'
        | 'apartmentCredit'
        | 'apartmentOwnership'
        | 'developerPaymentTerms'
        | 'developerRetentionTerms'
        | 'developerInsuranceTerms'
        | 'tenantSheetUrl'
        | 'customerBuilding'
        | 'unitStatus'
        | 'tamaApartments'
        | 'developerProfitPct'
        | 'developerAgreedPrice'
        | 'notes'
        | 'phase'
        | 'isTama'
        | 'tamaNotes'
      >
  >;

export interface INewProjectContext {
  creator: IUser;
  members: IProjectMemberAssignment[];
}

export type TInheritedProjectField = keyof Pick<
  IProject,
  'address' | 'addressCity' | 'addressPlaceId'
>;

export type TBuildingInheritance = Pick<
  IProject,
  TInheritedProjectField | 'notes' | 'members' | keyof IProjectLighting
>;

export interface IApartmentInheritance {
  members: IProjectMember[];
  parentNotes: string | null;
  inheritedFields: TInheritedProjectField[];
}

export type TApartmentInheritanceInput = Pick<
  IProject,
  | TInheritedProjectField
  | 'hasOwnTeam'
  | 'members'
  | 'hasOwnLighting'
  | keyof IProjectLighting
> &
  Partial<Pick<IProject, 'customer'>>;

export type TResolvedApartment = IProject & IApartmentInheritance;

export interface IApartmentPage extends ICursorPage<TResolvedApartment> {
  total: number;
}

export interface IApartmentDocumentLink {
  url: string;
  label: string;
}

export interface IApartmentDocuments {
  plans: IApartmentDocumentLink[];
  orders: IApartmentDocumentLink[];
  quotations: IApartmentDocumentLink[];
}

export interface IApartmentCommercialSummary {
  hasOrder: boolean;
  orderTotal: string | null;
  documents: IApartmentDocuments;
  plan: { status: string; version: number } | null;
  quotation: { status: string; number: string } | null;
}

export interface IApartmentCommercialRead {
  commercial: IApartmentCommercialSummary;
}

export type TApartmentReadPage = Omit<IApartmentPage, 'items'> &
  ICursorPage<
    TResolvedApartment & IProjectWaitingReason & IApartmentCommercialRead
  >;

export interface IProjectStageChangeRequest {
  changedBy: IUser;
  project: IProject;
  note: string | null;
  toStageId: string | null;
}

export interface IProjectStageCount {
  count: number;
  stageId: string;
}

export type TProjectCountsByStageId = Record<string, number>;

export interface IProjectStageCounts {
  total: number;
  byStage: TProjectCountsByStageId;
}

export interface IProjectDriveRootLock {
  projectId: string;
  candidateRootId: string | null;
}
