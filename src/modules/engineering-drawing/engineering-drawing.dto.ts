import {
  Min,
  IsIn,
  IsInt,
  IsArray,
  IsString,
  MaxLength,
  MinLength,
  IsOptional,
  ArrayUnique,
  ArrayMaxSize,
} from 'class-validator';

import {
  type DrawingAction,
  DRAWING_TRANSITIONS,
} from './engineering-drawing.constant';

export class SubmitDrawingDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  driveFileId!: string;
  @IsInt()
  @Min(0)
  previousVersion!: number;
  /** The worker's note to the manager, sent with the plan after going through the checklist. */
  @IsString()
  @IsOptional()
  @MaxLength(2000)
  note?: string;
}

export class PlanChecksDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  checks!: string[];
}

export class DrawingDecisionDto {
  @IsIn(Object.keys(DRAWING_TRANSITIONS))
  action!: DrawingAction;
  @IsString()
  @IsOptional()
  @MaxLength(2000)
  note?: string;
  @IsString()
  @IsOptional()
  @MaxLength(250)
  recipient?: string;
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  checks?: string[];
}
