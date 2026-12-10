import {
  Table,
  Model,
  Column,
  Default,
  DataType,
  CreatedAt,
  UpdatedAt,
  DeletedAt,
  PrimaryKey,
} from 'sequelize-typescript';

import type {
  TQuotationStatus,
  TQuotationRestorableStatus,
} from '../constants/quotation.constant';

import type { SaleTypeType } from '../constants/sale-type.constant';
import type { IQuotation } from '../interfaces/quotation.interface';
import type { QuotationKindType } from '../constants/quotation.constant';
import type { PaymentTermsType } from '@Constants/payment-terms.constant';
import type { IPaymentStage } from '@Interfaces/payment-configuration.interface';
import type { IQuotationRule } from '@Modules/quotation-rule/interfaces/quotation-rule.interface';

@Table({ tableName: 'quotations', paranoid: true })
export class Quotation
  extends Model<
    IQuotation,
    Omit<IQuotation, 'createdAt' | 'updatedAt' | 'deletedAt'>
  >
  implements IQuotation
{
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;
  @Column({ type: DataType.STRING(40), allowNull: false })
  declare number: string;
  @Column({ type: DataType.UUID, allowNull: false })
  declare customerId: string;
  @Column({ type: DataType.UUID, allowNull: true })
  declare salesAgentId: string | null;
  @Column({ type: DataType.STRING(20), allowNull: false })
  declare status: TQuotationStatus;
  @Column({ type: DataType.STRING(20), allowNull: true })
  declare cancelledFromStatus: TQuotationRestorableStatus | null;
  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  declare cancellationHistory: IQuotation['cancellationHistory'];
  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  declare rejectionHistory: IQuotation['rejectionHistory'];
  @Column({ type: DataType.DATEONLY, allowNull: false })
  declare date: string;
  @Column({ type: DataType.STRING(100), allowNull: false })
  declare brand: string;
  @Column({ type: DataType.JSONB, allowNull: false })
  declare brands: string[];
  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare warningScopeVersion: number;
  @Column({ type: DataType.STRING(40), allowNull: true })
  declare paymentTerms: PaymentTermsType | null;
  @Column({ type: DataType.STRING(1000), allowNull: false })
  declare paymentTermsNote: string;
  @Column({ type: DataType.JSONB, allowNull: false })
  declare paymentSchedule: IPaymentStage[];
  @Column({ type: DataType.DECIMAL(7, 4), allowNull: false })
  declare discountPercent: string;
  @Column({ type: DataType.DECIMAL(16, 2), allowNull: true })
  declare targetPretaxAmount: string | null;
  @Column({ type: DataType.TEXT, allowNull: true })
  declare apartmentOfferType: IQuotation['apartmentOfferType'];

  @Column({ type: DataType.STRING(20), allowNull: true })
  declare saleType: SaleTypeType | null;
  @Column({ type: DataType.DATE, allowNull: true })
  declare remindAt: Date | null;
  @Column({ type: DataType.DATE, allowNull: true })
  declare archivedAt: Date | null;
  @Column({ type: DataType.DECIMAL(7, 4), allowNull: false, defaultValue: 0 })
  declare developerPercent: string;
  @Column({
    type: DataType.STRING(10),
    allowNull: false,
    defaultValue: 'quote',
  })
  declare kind: QuotationKindType;
  @Column({ type: DataType.UUID, allowNull: true })
  declare fromQuotationId: string | null;
  @Column({ type: DataType.DATE, allowNull: true })
  declare orderedAt: Date | null;
  @Column({ type: DataType.DATE, allowNull: true })
  declare billingNotifiedAt: Date | null;
  @Column({ type: DataType.UUID, allowNull: true })
  declare billingSeenBy: string | null;
  @Column({ type: DataType.DATE, allowNull: true })
  declare billingSeenAt: Date | null;
  @Column({ type: DataType.DECIMAL(7, 4), allowNull: false })
  declare vatRate: string;
  @Column({ type: DataType.STRING(5000), allowNull: false })
  declare internalNotes: string;
  @Column({ type: DataType.STRING(200), allowNull: false, defaultValue: '' })
  declare title: string;
  @Column({ type: DataType.STRING(2000), allowNull: false, defaultValue: '' })
  declare customerNote: string;
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare version: number;
  @Column({ type: DataType.JSONB, allowNull: false })
  declare acknowledgedWarnings: string[];
  @Column({ type: DataType.UUID, allowNull: false })
  declare createdById: string;
  @Column({ type: DataType.STRING(160), allowNull: false })
  declare issuerName: string;
  @Column({ type: DataType.UUID, allowNull: false })
  declare updatedById: string;
  @Column({ type: DataType.UUID, allowNull: true })
  declare approvedById: string | null;
  @Column({ type: DataType.DATE, allowNull: true })
  declare approvedAt: Date | null;
  @Column({ type: DataType.JSONB, allowNull: false })
  declare ruleConfiguration: IQuotationRule[];
  @Column(DataType.VIRTUAL)
  declare customerName: string;
  @Column(DataType.VIRTUAL)
  declare projectName: string | null;

  @CreatedAt
  declare createdAt: Date;
  @UpdatedAt
  declare updatedAt: Date;
  @DeletedAt
  declare deletedAt: Date | null;
}
