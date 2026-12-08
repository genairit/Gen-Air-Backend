import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { IsUUID, IsString, MaxLength, IsOptional } from 'class-validator';

export class FindCustomerDuplicatesDto {
  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare taxId?: string;

  /** The customer being edited, so it never matches itself. */
  @IsOptional()
  @IsUUID()
  declare excludeId?: string;
}
