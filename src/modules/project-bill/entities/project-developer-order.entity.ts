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
  IProjectDeveloperOrder,
  TProjectDeveloperOrderWrite,
} from '../interfaces/project-developer-order.interface';

import { Project } from '@Modules/project/entities/project.entity';
import { PROJECT_DEVELOPER_ORDER } from '../constants/project-developer-order.constant';

@Table({ tableName: 'project_developer_orders', paranoid: true })
export class ProjectDeveloperOrder
  extends Model<IProjectDeveloperOrder, TProjectDeveloperOrderWrite>
  implements IProjectDeveloperOrder
{
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @ForeignKey(() => Project)
  @Column({ allowNull: false, type: DataType.UUID })
  declare projectId: string;

  @Column({ allowNull: false, type: DataType.DECIMAL })
  declare amount: string;

  @Column(DataType.DATEONLY)
  declare orderDate: string | null;

  @Column(DataType.STRING(PROJECT_DEVELOPER_ORDER.REFERENCE_MAX_LENGTH))
  declare reference: string | null;

  @Column(DataType.STRING(PROJECT_DEVELOPER_ORDER.NOTES_MAX_LENGTH))
  declare notes: string | null;

  @Default(false)
  @Column({ allowNull: false, type: DataType.BOOLEAN })
  declare isMain: boolean;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
