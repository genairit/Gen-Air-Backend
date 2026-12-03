import {
  IsUUID,
  IsEmail,
  Matches,
  IsString,
  MaxLength,
  IsDateString,
} from 'class-validator';

import { QuotationVersionDto } from './save-quotation.dto';

export class RecordCustomerDeliveryDto extends QuotationVersionDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(254)
  declare recipient: string;
}

export class SendCustomerQuotationDto extends QuotationVersionDto {
  @IsEmail()
  @MaxLength(254)
  declare recipient: string;
}

export class CustomerQuotationFollowUpDto extends QuotationVersionDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  declare followUpDate: string;
}

export class VerifyQuotationNondeliveryDto extends QuotationVersionDto {
  @IsUUID()
  declare requestId: string;
}
