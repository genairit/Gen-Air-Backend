import { IsDefined } from 'class-validator';

export class UpdateAppSettingDto {
  @IsDefined()
  value: unknown;
}
