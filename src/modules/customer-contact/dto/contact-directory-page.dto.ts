import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ContactDirectoryPageDto {
  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare search?: string;
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  declare cursor?: string;
}
