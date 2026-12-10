import { Matches, IsString, MaxLength } from 'class-validator';
import { FIELD_LENGTHS } from '@Constants/field-length.constant';

export class ApartmentSearchDto {
  @IsString()
  @Matches(/\S{2}/)
  @MaxLength(FIELD_LENGTHS.SEARCH_QUERY)
  declare search: string;
}
