import {
  Min,
  IsIn,
  IsArray,
  IsObject,
  IsString,
  IsNumber,
  MaxLength,
  IsBoolean,
  IsOptional,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';

import {
  BOQ_LIMITS,
  BOQ_SCOPES,
  BOQ_SMOKE_KINDS,
} from '../boq-estimate.constant';

import type {
  TBoqScope,
  IBoqParams,
  IBoqEstimateData,
} from '../boq-estimate.interface';

import { Type } from 'class-transformer';

export class SaveBoqEstimateDto {
  @IsString()
  @MaxLength(BOQ_LIMITS.NAME_LENGTH)
  declare name: string;

  @IsIn([...BOQ_SCOPES])
  declare scope: TBoqScope;

  @IsObject()
  declare data: IBoqEstimateData;
}

export class BoqPriceItemDto {
  @IsString()
  @MaxLength(BOQ_LIMITS.CODE_LENGTH)
  declare code: string;

  @IsString()
  @MaxLength(BOQ_LIMITS.TEXT_LENGTH)
  declare description: string;

  @IsString()
  @MaxLength(20)
  declare unit: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  declare price: number;

  @IsString()
  @MaxLength(BOQ_LIMITS.CODE_LENGTH)
  declare category: string;
}

export class SaveBoqPricesDto {
  @IsArray()
  @ArrayMaxSize(BOQ_LIMITS.PRICE_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => BoqPriceItemDto)
  declare items: BoqPriceItemDto[];
}

export class BoqSmokeItemDto {
  @IsString()
  @MaxLength(BOQ_LIMITS.CODE_LENGTH)
  declare code: string;

  @IsString()
  @MaxLength(BOQ_LIMITS.TEXT_LENGTH)
  declare description: string;

  @IsString()
  @MaxLength(20)
  declare unit: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  declare net: number;

  @IsIn([...BOQ_SMOKE_KINDS])
  declare kind: (typeof BOQ_SMOKE_KINDS)[number];

  @IsOptional()
  @IsBoolean()
  declare waste?: boolean;

  @IsString()
  @MaxLength(80)
  declare group: string;
}

export class SaveBoqSmokeItemsDto {
  @IsArray()
  @ArrayMaxSize(BOQ_LIMITS.PRICE_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => BoqSmokeItemDto)
  declare items: BoqSmokeItemDto[];
}

export class BoqModelMapEntryDto {
  @IsString()
  @MaxLength(BOQ_LIMITS.CODE_LENGTH)
  declare model: string;

  @IsString()
  @MaxLength(BOQ_LIMITS.CODE_LENGTH)
  declare code: string;
}

export class SaveBoqParamsDto {
  @IsObject()
  declare params: IBoqParams;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BoqModelMapEntryDto)
  declare modelMap: BoqModelMapEntryDto[];
}
