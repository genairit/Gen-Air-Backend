import { Transaction } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { AppSetting } from './entities/app-setting.entity';
import { TAppSettingKey } from './constants/app-setting.constant';

@Injectable()
export class AppSettingRepository {
  findAll(): Promise<AppSetting[]> {
    return AppSetting.findAll({ order: [['key', 'ASC']] });
  }

  findByKey(key: TAppSettingKey): Promise<AppSetting | null> {
    return AppSetting.findByPk(key);
  }

  async upsert(
    key: TAppSettingKey,
    value: unknown,
    updatedBy: string,
    transaction?: Transaction,
  ): Promise<AppSetting> {
    await AppSetting.upsert({ key, value, updatedBy }, { transaction });

    return AppSetting.findByPk(key, {
      rejectOnEmpty: true,
      transaction,
    });
  }
}
