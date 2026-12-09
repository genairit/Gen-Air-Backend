import { TAppSettingKey } from '../constants/app-setting.constant';

export type TAppSettingWrite = Pick<IAppSetting, 'key' | 'value' | 'updatedBy'>;

export interface IAppSetting {
  value: unknown;
  createdAt: Date;
  updatedAt: Date;
  key: TAppSettingKey;
  updatedBy: string | null;
}
