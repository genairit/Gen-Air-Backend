import { IUser } from '@Modules/user/interfaces/user.interface';
import type { ClientKindType } from '../constants/client-kind.constant';
import type { PaymentTermsType } from '@Constants/payment-terms.constant';
import type { IPaymentStage } from '@Interfaces/payment-configuration.interface';
import type { SaleTypeType } from '@Modules/quotation/constants/sale-type.constant';
import { PrioritySyncStatusType } from '../constants/priority-sync-status.constant';
import { ProjectDetailFieldSetType } from '@Constants/project-detail-field-set.constant';
import { ICustomerContact } from '@Modules/customer-contact/interfaces/customer-contact.interface';

export interface ICustomer {
  id: string;
  name: string;
  address: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: IUser;
  createdById: string;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  deletedAt: Date | null;
  priorityId: string | null;
  contactName: string | null;
  prioritySyncAttempts: number;
  prioritySyncedAt: Date | null;
  saleType?: SaleTypeType | null;
  primaryContactId?: string | null;
  prioritySyncError: string | null;
  primaryContact?: ICustomerContact;
  paymentSchedule?: IPaymentStage[];
  clientKind: ClientKindType | null;
  paymentTerms?: PaymentTermsType | null;
  customerType: ProjectDetailFieldSetType;
  prioritySyncStatus: PrioritySyncStatusType;
}

export interface ICustomerFilter {
  search: string | null;
  clientKind: string | null;
  prioritySyncStatus: PrioritySyncStatusType | null;
}

export interface ICustomerListCounts {
  customerId: string;
  projectCount: number;
  openQuotationCount: number;
}

export interface ICustomerSyncStatusCount {
  count: number;
  prioritySyncStatus: PrioritySyncStatusType;
}

export type TCustomerSyncStatusCounts = Record<PrioritySyncStatusType, number>;

type TCustomerEditableField =
  | 'paymentTerms'
  | 'paymentSchedule'
  | 'name'
  | 'phone'
  | 'email'
  | 'taxId'
  | 'address'
  | 'contactName'
  | 'customerType'
  | 'clientKind';

export type TCustomerCreationAttributes = Pick<
  ICustomer,
  TCustomerEditableField | 'createdById'
> &
  Partial<Pick<ICustomer, 'primaryContactId' | 'saleType'>>;

export type TCustomerUpdateAttributes = Partial<
  Pick<ICustomer, TCustomerEditableField | 'primaryContactId' | 'saleType'>
>;

export interface ICustomerDuplicate {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  taxId: string | null;
  reasons: ('tax_id' | 'phone' | 'email' | 'name')[];
}
