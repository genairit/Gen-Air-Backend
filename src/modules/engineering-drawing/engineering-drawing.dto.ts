import {
  Min,
  IsIn,
  IsInt,
  IsUUID,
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
  @IsOptional()
  @IsUUID()
  quotationId?: string;
  @IsInt()
  @Min(0)
  previousVersion!: number;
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
