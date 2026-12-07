import {
  Matches,
  IsArray,
  IsString,
  MaxLength,
  IsBoolean,
  IsNotEmpty,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';
import { Trim } from '@Decorators/trim.decorator';
import { PROJECT_MILESTONE } from '../constants/project-payment-milestone.constant';

export class ProjectMilestoneDto {
  @Trim()
  @IsString()
  @Matches(PROJECT_MILESTONE.PERCENT_PATTERN)
  declare percent: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(PROJECT_MILESTONE.LABEL_MAX_LENGTH)
  declare label: string;

  @IsBoolean()
  declare isReached: boolean;
}

export class ReplaceProjectMilestonesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMaxSize(PROJECT_MILESTONE.MAX_COUNT)
  @Type(() => ProjectMilestoneDto)
  declare milestones: ProjectMilestoneDto[];
}
