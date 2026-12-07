import {
  IsUUID,
  Matches,
  IsArray,
  IsString,
  ArrayMaxSize,
  ArrayMinSize,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';
import { Trim } from '@Decorators/trim.decorator';
import { PROJECT_DEVELOPER_ORDER } from '../constants/project-developer-order.constant';

export class AgreedPriceDto {
  @IsUUID()
  declare apartmentId: string;

  @Trim()
  @IsString()
  @Matches(PROJECT_DEVELOPER_ORDER.AMOUNT_PATTERN)
  declare price: string;
}

export class SetAgreedPricesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PROJECT_DEVELOPER_ORDER.MAX_BULK_PRICES)
  @ValidateNested({ each: true })
  @Type(() => AgreedPriceDto)
  declare prices: AgreedPriceDto[];
}
