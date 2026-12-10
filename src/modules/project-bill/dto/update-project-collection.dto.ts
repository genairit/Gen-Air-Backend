import {
  IsIn,
  Matches,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import {
  COLLECTION_STAGE_VALUES,
  type CollectionStageType,
} from '../constants/project-collection.constant';

import { ApiPropertyOptional } from '@nestjs/swagger';

/** Each field is optional; sending null clears it. */
export class UpdateProjectCollectionDto {
  @ApiPropertyOptional({ enum: COLLECTION_STAGE_VALUES, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsIn(COLLECTION_STAGE_VALUES)
  stage?: CollectionStageType | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(100)
  handler?: string | null;

  @ApiPropertyOptional({ example: '2026-12-31', nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  followUpOn?: string | null;
}
