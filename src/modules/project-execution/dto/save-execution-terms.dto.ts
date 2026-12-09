import {
  Min,
  Max,
  IsInt,
  IsArray,
  IsString,
  MaxLength,
  MinLength,
  ArrayMaxSize,
  ArrayMinSize,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';

export class SaveExecutionStageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  declare name: string;

  @IsInt()
  @Min(0)
  @Max(100)
  declare pct: number;

  /** One work item per entry; an item whose text is unchanged keeps its marks. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(60, { each: true })
  declare items: string[];
}

export class SaveExecutionTermsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => SaveExecutionStageDto)
  declare stages: SaveExecutionStageDto[];
}
