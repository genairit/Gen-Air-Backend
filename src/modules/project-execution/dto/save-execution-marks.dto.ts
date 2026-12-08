import {
  IsIn,
  IsArray,
  IsOptional,
  ArrayMaxSize,
  ArrayMinSize,
} from 'class-validator';

import {
  EXECUTION_STATES,
  EXECUTION_ITEM_KEYS,
} from '../project-execution.constant';

import { Type } from 'class-transformer';

export class SaveExecutionMarksDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(EXECUTION_ITEM_KEYS.length)
  @IsIn(EXECUTION_ITEM_KEYS, { each: true })
  declare itemKeys: string[];

  /** null clears the marks. */
  @IsOptional()
  @IsIn([...EXECUTION_STATES])
  @Type(() => String)
  declare state: (typeof EXECUTION_STATES)[number] | null;
}
