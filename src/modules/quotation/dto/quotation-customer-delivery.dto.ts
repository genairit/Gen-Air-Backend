import {
  IsUUID,
  IsEmail,
  IsArray,
  Matches,
  IsString,
  MaxLength,
  IsOptional,
  ValidateIf,
  ArrayMinSize,
  ArrayMaxSize,
  IsDateString,
} from 'class-validator';

import { QuotationVersionDto } from './save-quotation.dto';
import { QUOTATION_EMAIL_LIMITS } from '@Modules/quotation-execution-email/constants/quotation-execution-email.constant';

const MAX_EMAIL_LENGTH = 254;
const MAX_RECIPIENTS = QUOTATION_EMAIL_LIMITS.MAX_RECIPIENTS;

export class RecordCustomerDeliveryDto extends QuotationVersionDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(MAX_RECIPIENTS * (MAX_EMAIL_LENGTH + 2) - 2)
  declare recipient: string;
}

export class SendCustomerQuotationDto extends QuotationVersionDto {
  @ValidateIf((input: SendCustomerQuotationDto) => input.recipients == null)
  @IsEmail()
  @MaxLength(MAX_EMAIL_LENGTH)
  declare recipient?: string;

  @ValidateIf((input: SendCustomerQuotationDto) => input.recipients != null)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_RECIPIENTS)
  @IsEmail({}, { each: true })
  @MaxLength(MAX_EMAIL_LENGTH, { each: true })
  declare recipients?: string[];
}

export class SendCustomerQuotationCopyDto extends SendCustomerQuotationDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECIPIENTS)
  @IsEmail({}, { each: true })
  @MaxLength(MAX_EMAIL_LENGTH, { each: true })
  declare cc?: string[];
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
