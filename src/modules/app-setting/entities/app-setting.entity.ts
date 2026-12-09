import {
  Table,
  Model,
  Column,
  DataType,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
} from 'sequelize-typescript';

import {
  type TAppSettingKey,
  APP_SETTING_KEY_VALUES,
} from '../constants/app-setting.constant';

import {
  IAppSetting,
  TAppSettingWrite,
} from '../interfaces/app-setting.interface';

@Table({ tableName: 'app_settings' })
export class AppSetting
  extends Model<IAppSetting, TAppSettingWrite>
  implements IAppSetting
{
  @PrimaryKey
  @Column(DataType.ENUM(...APP_SETTING_KEY_VALUES))
  declare key: TAppSettingKey;

  @Column({ allowNull: false, type: DataType.JSONB })
  declare value: unknown;

  @Column(DataType.UUID)
  declare updatedBy: string | null;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
