import {
  IsIn,
  IsUUID,
  IsArray,
  Matches,
  IsString,
  IsBoolean,
  MaxLength,
  IsOptional,
  ArrayMaxSize,
} from 'class-validator';

import {
  type TaskType,
  SLOT_TASK_TYPES,
} from '../constants/task-type.constant';

export class StartSlotDto {
  @IsIn(SLOT_TASK_TYPES) declare type: TaskType;
}
export class SetHandlerDto {
  @IsIn(['case', 'billing']) declare kind: 'case' | 'billing';
  @IsOptional() @IsUUID() declare userId?: string | null;
}
export class ChecklistItemDto {
  @IsString() @Matches(/\S/) @MaxLength(200) declare text: string;
  @IsBoolean() declare done: boolean;
  @IsOptional()
  @IsString()
  @MaxLength(60)
  declare stage?: string | null;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  declare due?: string | null;
}

export class ApartmentProgressDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  declare ids: string[];
}
