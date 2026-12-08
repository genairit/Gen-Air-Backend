import {
  IsIn,
  Matches,
  IsString,
  MaxLength,
  IsOptional,
} from 'class-validator';

import {
  DEVELOPER_ORDER,
  APARTMENT_COMMERCIAL,
  APARTMENT_OWNERSHIP_OPTIONS,
  type ApartmentOwnershipType,
} from '../constants/apartment-commercial.constant';

import { Trim } from '@Decorators/trim.decorator';

export class ApartmentCommercialDetailsDto {
  @IsOptional()
  @IsIn(APARTMENT_OWNERSHIP_OPTIONS.map(({ value }) => value))
  declare apartmentOwnership?: ApartmentOwnershipType | null;

  @Trim()
  @IsOptional()
  @IsString()
  @Matches(APARTMENT_COMMERCIAL.CREDIT_PATTERN)
  @MaxLength(APARTMENT_COMMERCIAL.CREDIT_MAX_LENGTH)
  declare apartmentCredit?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @Matches(DEVELOPER_ORDER.AMOUNT_PATTERN)
  @MaxLength(DEVELOPER_ORDER.AMOUNT_MAX_LENGTH)
  declare developerAgreedPrice?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(APARTMENT_COMMERCIAL.BUILDING_MAX_LENGTH)
  declare customerBuilding?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(APARTMENT_COMMERCIAL.UNIT_STATUS_MAX_LENGTH)
  declare unitStatus?: string | null;
}
