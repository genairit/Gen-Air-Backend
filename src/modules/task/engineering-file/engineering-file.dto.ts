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
  TASK_TYPE_VALUES,
} from '../constants/task-type.constant';

export class StartSlotDto {
  @IsIn(TASK_TYPE_VALUES) declare type: TaskType;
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
