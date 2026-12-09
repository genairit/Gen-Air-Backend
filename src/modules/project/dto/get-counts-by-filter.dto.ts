import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { IsIn, IsUUID, IsString, MaxLength, IsOptional } from 'class-validator';

export class GetProjectCountsByFilterDto {
  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare search?: string;

  @IsOptional()
  @IsUUID()
  declare projectTypeId?: string;

  @IsOptional()
  @IsUUID()
  declare managerId?: string;

  /** 'true' also lists archived projects. */
  @IsOptional()
  @IsIn(['true'])
  declare archived?: 'true';
}
