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
  IProjectMilestone,
  TProjectMilestoneWrite,
} from '../interfaces/project-payment-milestone.interface';

import { Project } from '@Modules/project/entities/project.entity';
import { PROJECT_MILESTONE } from '../constants/project-payment-milestone.constant';
import type { MilestoneTriggerType } from '../constants/project-payment-milestone.constant';

@Table({ tableName: 'project_payment_milestones' })
export class ProjectPaymentMilestone
  extends Model<IProjectMilestone, TProjectMilestoneWrite>
  implements IProjectMilestone
{
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @ForeignKey(() => Project)
  @Column({ allowNull: false, type: DataType.UUID })
  declare projectId: string;

  @Column({ allowNull: false, type: DataType.INTEGER })
  declare position: number;

  @Column({ allowNull: false, type: DataType.DECIMAL })
  declare percent: string;

  @Column({
    allowNull: false,
    type: DataType.STRING(PROJECT_MILESTONE.LABEL_MAX_LENGTH),
  })
  declare label: string;

  @Default(false)
  @Column({ allowNull: false, type: DataType.BOOLEAN })
  declare isReached: boolean;

  @Default('manual')
  @Column({ allowNull: false, type: DataType.STRING(20) })
  declare triggerEvent: MilestoneTriggerType;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
