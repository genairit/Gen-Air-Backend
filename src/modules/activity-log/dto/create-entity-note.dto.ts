import {
  IsEnum,
  IsUUID,
  IsString,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';

import {
  ENTITY_LOG_TYPES,
  ACTIVITY_TEXT_MAX_LENGTH,
} from '../constants/activity-log.constant';

import { Trim } from '@Decorators/trim.decorator';
import type { TEntityLogType } from '../constants/activity-log.constant';

export class CreateEntityNoteDto {
  @IsEnum(ENTITY_LOG_TYPES)
  declare entityType: TEntityLogType;

  @IsUUID()
  declare entityId: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACTIVITY_TEXT_MAX_LENGTH)
  declare text: string;
}
