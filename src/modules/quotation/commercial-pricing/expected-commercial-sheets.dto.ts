import {
  IsArray,
  IsString,
  MaxLength,
  IsNotEmpty,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';

class ExpectedCommercialSheetDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  declare number: string;

  @IsString()
  @MaxLength(80)
  declare revision: string;
}

export class ExpectedCommercialSheetsDto {
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => ExpectedCommercialSheetDto)
  declare sheets: ExpectedCommercialSheetDto[];
}
