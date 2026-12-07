import {
  Matches,
  IsString,
  MaxLength,
  IsBoolean,
  IsOptional,
  IsNotEmpty,
  IsDateString,
} from 'class-validator';

import { Trim } from '@Decorators/trim.decorator';
import { PROJECT_DEVELOPER_ORDER } from '../constants/project-developer-order.constant';

export class CreateProjectDeveloperOrderDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Matches(PROJECT_DEVELOPER_ORDER.AMOUNT_PATTERN)
  declare amount: string;

  @IsOptional()
  @IsDateString()
  declare orderDate?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(PROJECT_DEVELOPER_ORDER.REFERENCE_MAX_LENGTH)
  declare reference?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(PROJECT_DEVELOPER_ORDER.NOTES_MAX_LENGTH)
  declare notes?: string | null;

  @IsOptional()
  @IsBoolean()
  declare isMain?: boolean;
}
