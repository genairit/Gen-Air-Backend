import {
  Injectable,
  BadRequestException,
  PayloadTooLargeException,
} from '@nestjs/common';

import {
  type TAppSettingKey,
  APP_SETTING_KEY_VALUES,
  APP_SETTING_MAX_VALUE_BYTES,
} from './constants/app-setting.constant';

import { AppSettingRepository } from './app-setting.repository';
import { IAppSetting } from './interfaces/app-setting.interface';

@Injectable()
export class AppSettingService {
  constructor(private readonly appSettingRepository: AppSettingRepository) {}

  getAll(): Promise<IAppSetting[]> {
    return this.appSettingRepository.findAll();
  }

  async getByKey(key: string): Promise<IAppSetting | null> {
    return this.appSettingRepository.findByKey(this.parseKey(key));
  }

  async save(
    key: string,
    value: unknown,
    userId: string,
  ): Promise<IAppSetting> {
    const parsedKey = this.parseKey(key);

    if (
      Buffer.byteLength(JSON.stringify(value)) > APP_SETTING_MAX_VALUE_BYTES
    ) {
      throw new PayloadTooLargeException(`Setting ${key} is too large`);
    }

    return this.appSettingRepository.upsert(parsedKey, value, userId);
  }

  private parseKey(key: string): TAppSettingKey {
    const parsed = APP_SETTING_KEY_VALUES.find((known) => known === key);

    if (!parsed) {
      throw new BadRequestException(`Unknown setting ${key}`);
    }

    return parsed;
  }
}
