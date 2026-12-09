import {
  IsIn,
  Matches,
  IsArray,
  IsOptional,
  ArrayMaxSize,
  ArrayMinSize,
} from 'class-validator';

import {
  EXECUTION_STATES,
  EXECUTION_ITEM_KEY_PATTERN,
} from '../project-execution.constant';

import { Type } from 'class-transformer';

export class SaveExecutionMarksDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @Matches(EXECUTION_ITEM_KEY_PATTERN, { each: true })
  declare itemKeys: string[];

  /** null clears the marks. */
  @IsOptional()
  @IsIn([...EXECUTION_STATES])
  @Type(() => String)
  declare state: (typeof EXECUTION_STATES)[number] | null;
}
