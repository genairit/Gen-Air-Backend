import {
  IsUrl,
  Matches,
  IsString,
  MaxLength,
  IsOptional,
} from 'class-validator';

import { Trim } from '@Decorators/trim.decorator';
import { DEVELOPER_ORDER } from '../constants/apartment-commercial.constant';

export class BuildingDeveloperOrderDto {
  @Trim()
  @IsOptional()
  @IsString()
  @Matches(DEVELOPER_ORDER.PROFIT_PCT_PATTERN)
  declare developerProfitPct?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(DEVELOPER_ORDER.TERMS_MAX_LENGTH)
  declare developerPaymentTerms?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(DEVELOPER_ORDER.TERMS_MAX_LENGTH)
  declare developerRetentionTerms?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(DEVELOPER_ORDER.TERMS_MAX_LENGTH)
  declare developerInsuranceTerms?: string | null;

  @Trim()
  @IsOptional()
  @IsUrl()
  @MaxLength(DEVELOPER_ORDER.TENANT_SHEET_URL_MAX_LENGTH)
  declare tenantSheetUrl?: string | null;
}
