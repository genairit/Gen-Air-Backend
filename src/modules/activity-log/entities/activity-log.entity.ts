import {
  Table,
  Model,
  Column,
  Default,
  DataType,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
} from 'sequelize-typescript';

import {
  ActivityEntityType,
  ACTIVITY_TEXT_MAX_LENGTH,
  ACTIVITY_ENTITY_TYPE_VALUES,
} from '../constants/activity-log.constant';

import {
  IActivityLog,
  TActivityLogWrite,
} from '../interfaces/activity-log.interface';

@Table({
  tableName: 'activity_logs',
  indexes: [
    {
      name: 'idx_activity_logs_entity',
      fields: ['entity_type', 'entity_id', 'created_at'],
    },
    { name: 'idx_activity_logs_project', fields: ['project_id', 'created_at'] },
  ],
})
export class ActivityLog
  extends Model<IActivityLog, TActivityLogWrite>
  implements IActivityLog
{
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @Column({
    allowNull: false,
    type: DataType.ENUM(...ACTIVITY_ENTITY_TYPE_VALUES),
  })
  declare entityType: ActivityEntityType;

  @Column({ allowNull: false, type: DataType.UUID })
  declare entityId: string;

  @Column(DataType.UUID)
  declare projectId: string | null;

  @Column({
    allowNull: false,
    type: DataType.STRING(ACTIVITY_TEXT_MAX_LENGTH),
  })
  declare text: string;

  @Default('event')
  @Column({ allowNull: false, type: DataType.STRING(10) })
  declare kind: 'event' | 'note';

  @Column(DataType.UUID)
  declare actorId: string | null;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
