import {
  IsIn,
  IsUUID,
  IsArray,
  Matches,
  IsString,
  IsBoolean,
  MaxLength,
  ArrayMaxSize,
} from 'class-validator';

import {
  type TaskType,
  SLOT_TASK_TYPES,
} from '../constants/task-type.constant';

export class StartSlotDto {
  @IsIn(SLOT_TASK_TYPES) declare type: TaskType;
}
export class ChecklistItemDto {
  @IsString() @Matches(/\S/) @MaxLength(200) declare text: string;
  @IsBoolean() declare done: boolean;
}

export class ApartmentProgressDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  declare ids: string[];
}
