import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';

export const APARTMENT_DOCUMENT_ID_LIMIT = 50;

export class ApartmentDocumentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(APARTMENT_DOCUMENT_ID_LIMIT)
  @IsUUID('all', { each: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  declare ids: string[];
}
