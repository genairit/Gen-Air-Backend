import {
  IsIn,
  IsUUID,
  Matches,
  IsString,
  MaxLength,
  IsOptional,
} from 'class-validator';

import {
  PROJECT_PHASE_VALUES,
  type ProjectPhaseType,
} from '../constants/project-phase.constant';

import { FIELD_LENGTHS } from '@Constants/field-length.constant';

/** One project type id, or several separated by commas (a kind group of the projects list). */
const TYPE_ID_LIST_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(,[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}){0,9}$/i;

export class GetProjectCountsByFilterDto {
  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare search?: string;

  @IsOptional()
  @IsString()
  @Matches(TYPE_ID_LIST_PATTERN)
  declare projectTypeId?: string;

  @IsOptional()
  @IsIn(PROJECT_PHASE_VALUES)
  declare phase?: ProjectPhaseType;

  @IsOptional()
  @IsUUID()
  declare managerId?: string;

  /** 'true' also lists archived projects. */
  @IsOptional()
  @IsIn(['true'])
  declare archived?: 'true';
}
