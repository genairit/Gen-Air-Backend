import {
  IsIn,
  Matches,
  IsArray,
  IsString,
  MaxLength,
  IsBoolean,
  IsOptional,
  IsNotEmpty,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';

import {
  PROJECT_MILESTONE,
  MILESTONE_TRIGGERS,
} from '../constants/project-payment-milestone.constant';

import { Type } from 'class-transformer';
import { Trim } from '@Decorators/trim.decorator';
import type { MilestoneTriggerType } from '../constants/project-payment-milestone.constant';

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

  @IsOptional()
  @IsIn(MILESTONE_TRIGGERS)
  declare triggerEvent?: MilestoneTriggerType;
}

export class ReplaceProjectMilestonesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMaxSize(PROJECT_MILESTONE.MAX_COUNT)
  @Type(() => ProjectMilestoneDto)
  declare milestones: ProjectMilestoneDto[];
}
