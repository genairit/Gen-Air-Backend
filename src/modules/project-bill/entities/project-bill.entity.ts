import {
  Table,
  Model,
  Column,
  Default,
  DataType,
  CreatedAt,
  UpdatedAt,
  ForeignKey,
  PrimaryKey,
} from 'sequelize-typescript';

import {
  PROJECT_BILL,
  PROJECT_BILL_STATUS,
  type ProjectBillStatusType,
} from '../constants/project-bill.constant';

import {
  IProjectBill,
  TProjectBillWrite,
} from '../interfaces/project-bill.interface';

import { Project } from '@Modules/project/entities/project.entity';

@Table({ tableName: 'project_bills', paranoid: true })
export class ProjectBill
  extends Model<IProjectBill, TProjectBillWrite>
  implements IProjectBill
{
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @ForeignKey(() => Project)
  @Column({ allowNull: false, type: DataType.UUID })
  declare projectId: string;

  @Column({
    allowNull: false,
    type: DataType.STRING(PROJECT_BILL.DETAILS_MAX_LENGTH),
  })
  declare details: string;

  @Column(DataType.DATEONLY)
  declare billDate: string | null;

  @Column(DataType.DECIMAL)
  declare submittedAmount: string | null;

  @Column(DataType.DECIMAL)
  declare paidAmount: string | null;

  @Default(PROJECT_BILL_STATUS.PENDING_APPROVAL)
  @Column({
    allowNull: false,
    type: DataType.STRING(PROJECT_BILL.STATUS_MAX_LENGTH),
  })
  declare status: ProjectBillStatusType;

  @Column(DataType.DATEONLY)
  declare approvedAt: string | null;

  @Column(DataType.DATEONLY)
  declare paidAt: string | null;

  @Column(DataType.STRING(PROJECT_BILL.REFERENCE_MAX_LENGTH))
  declare dealNo: string | null;

  @Column(DataType.STRING(PROJECT_BILL.REFERENCE_MAX_LENGTH))
  declare taxInvoiceNo: string | null;

  @Column(DataType.STRING(PROJECT_BILL.REFERENCE_MAX_LENGTH))
  declare receiptNo: string | null;

  @Column(DataType.STRING(PROJECT_BILL.NOTES_MAX_LENGTH))
  declare notes: string | null;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
