import { CursorPaginationDto } from '@Dto/cursor-pagination.dto';
import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { IsIn, IsUUID, IsString, MaxLength, IsOptional } from 'class-validator';

export class GetApartmentsByFilterDto extends CursorPaginationDto {
  @IsOptional()
  @IsIn(['asc', 'desc'])
  declare nameSort?: 'asc' | 'desc';

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare search?: string;

  @IsOptional()
  @IsUUID()
  declare stageId?: string;
}
