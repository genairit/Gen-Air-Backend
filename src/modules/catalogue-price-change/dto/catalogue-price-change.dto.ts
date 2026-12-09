import {
  Max,
  Min,
  IsIn,
  IsNumber,
  IsString,
  MaxLength,
  IsOptional,
} from 'class-validator';

import {
  PRICE_ROUNDING,
  PRICE_CHANGE_LIMITS,
} from '../catalogue-price-change.constant';

import {
  CATALOGUE_SYSTEMS,
  CATALOGUE_CATEGORIES,
} from '@Modules/catalogue-item/constants/catalogue-directory.constant';

import { Type } from 'class-transformer';

export class CataloguePriceChangeDto {
  @IsOptional() @IsString() @MaxLength(200) declare search?: string;
  @IsOptional() @IsString() @MaxLength(100) declare brand?: string;
  @IsOptional() @IsIn(CATALOGUE_CATEGORIES) declare category?: string;
  @IsOptional() @IsIn(CATALOGUE_SYSTEMS) declare system?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-PRICE_CHANGE_LIMITS.MAX_PERCENT)
  @Max(PRICE_CHANGE_LIMITS.MAX_PERCENT)
  declare percent: number;

  @IsIn([...PRICE_ROUNDING])
  declare rounding: (typeof PRICE_ROUNDING)[number];
}
