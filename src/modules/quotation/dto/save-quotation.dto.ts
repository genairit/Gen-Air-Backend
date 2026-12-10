import {
  Max,
  Min,
  IsIn,
  IsInt,
  IsUUID,
  IsArray,
  Matches,
  IsString,
  MaxLength,
  ValidateIf,
  IsOptional,
  IsDateString,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';

import {
  SALE_TYPE_VALUES,
  type SaleTypeType,
} from '../constants/sale-type.constant';

import {
  SYSTEM_TYPES,
  MAX_SECTIONS,
  type TSystemType,
  MAX_ITEMS_PER_SECTION,
  MAX_QUOTATION_CANCELLATION_REASON_LENGTH,
} from '../constants/quotation.constant';

import {
  PAYMENT_TERMS_VALUES,
  type PaymentTermsType,
} from '@Constants/payment-terms.constant';

import { Type } from 'class-transformer';
import { PaymentStageDto } from '@Dto/payment-stage.dto';
import type { IQuotation } from '../interfaces/quotation.interface';
import { QUOTATION_STATUS } from '@Modules/quotation/constants/quotation.constant';
import { PAYMENT_CONFIGURATION_LIMITS } from '@Constants/payment-configuration.constant';

export class QuotationItemDto {
  @IsUUID()
  declare id: string;
  @IsUUID()
  declare catalogueItemId: string;
  @ValidateIf((_o, v) => v !== null)
  @IsUUID()
  declare parentItemId: string | null;
  @IsString()
  @MaxLength(MAX_QUOTATION_CANCELLATION_REASON_LENGTH)
  declare description: string;
  @Matches(/^-?\d{1,12}(?:\.\d{1,4})?$/)
  declare quotedPrice: string;
  @Matches(/^-?\d{1,8}(?:\.\d{1,4})?$/)
  declare quantity: string;
  @IsString()
  @MaxLength(200)
  declare location: string;
  @ValidateIf((_o, v) => v !== null)
  @Matches(/^[A-J]$/)
  declare circuit: string | null;
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(1)
  @Max(100000000)
  declare requestedCapacityBtu: number | null;
}
export class QuotationSectionDto {
  @IsUUID()
  declare id: string;
  @IsString()
  @MaxLength(200)
  declare title: string;
  @IsIn(SYSTEM_TYPES)
  declare systemType: TSystemType;
  @ValidateIf((_o, v) => v !== null && v != null)
  @IsString()
  @MaxLength(100)
  declare brand?: string | null;
  @ValidateIf((_o, v) => v != null)
  @IsUUID()
  declare floorId?: string | null;
  @ValidateIf((_o, v) => v != null)
  @IsString()
  @MaxLength(200)
  @Matches(/\S/u)
  declare floorName?: string | null;
  @IsArray()
  @ArrayMaxSize(MAX_ITEMS_PER_SECTION)
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  declare items: QuotationItemDto[];
}
export class CreateQuotationDto {
  @IsUUID()
  declare customerId: string;
  @IsUUID()
  declare projectId: string;
  @ValidateIf((_o, v) => v != null)
  @IsUUID()
  declare salesAgentId?: string | null;
}
export class SaveQuotationDto {
  @IsInt()
  @Min(1)
  declare version: number;
  @IsUUID()
  declare customerId: string;
  @IsUUID()
  declare projectId: string;
  @ValidateIf((_o, v) => v != null)
  @IsUUID()
  declare salesAgentId?: string | null;
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  declare date: string;
  @IsString()
  @MaxLength(100)
  declare brand: string;
  @ValidateIf((_o, v) => v != null)
  @IsArray()
  @ArrayMaxSize(14)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  declare brands?: string[];
  @ValidateIf((_o, v) => v !== null)
  @IsIn(PAYMENT_TERMS_VALUES)
  declare paymentTerms: PaymentTermsType | null;
  @IsString()
  @MaxLength(1000)
  declare paymentTermsNote: string;
  @IsArray()
  @ArrayMaxSize(PAYMENT_CONFIGURATION_LIMITS.STAGES)
  @ValidateNested({ each: true })
  @Type(() => PaymentStageDto)
  declare paymentSchedule: PaymentStageDto[];
  @Matches(/^(?:100|[0-9]{1,2})(?:\.[0-9]{1,4})?$/)
  declare discountPercent: string;
  @IsOptional()
  @Matches(/^(?:[0-9]|[1-9][0-9])(?:\.[0-9]{1,4})?$/)
  declare developerPercent?: string;
  @ValidateIf((_o, v) => v !== null)
  @Matches(/^\d{1,14}(?:\.\d{1,2})?$/)
  declare targetPretaxAmount: string | null;
  @ValidateIf((_object, value) => value != null)
  @IsIn(['standard', 'upgrade'])
  declare apartmentOfferType?: IQuotation['apartmentOfferType'];
  @ValidateIf((_object, value) => value != null)
  @IsIn(SALE_TYPE_VALUES)
  declare saleType?: SaleTypeType | null;
  @IsString()
  @MaxLength(5000)
  declare internalNotes: string;
  /** Omitted by older editors: the stored title stays. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  declare title?: string;
  /** Omitted by older editors: the stored note stays. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  declare customerNote?: string;
  @IsArray()
  @ArrayMaxSize(MAX_SECTIONS)
  @ValidateNested({ each: true })
  @Type(() => QuotationSectionDto)
  declare sections: QuotationSectionDto[];
}
export class QuotationTransitionDto {
  @IsInt()
  @Min(1)
  declare version: number;
  @IsIn([
    QUOTATION_STATUS.DRAFT,
    QUOTATION_STATUS.REVIEW,
    QUOTATION_STATUS.APPROVED,
  ])
  declare status: 'draft' | 'review' | 'approved';
}
export class QuotationVersionDto {
  @IsInt()
  @Min(1)
  declare version: number;
}
export class QuotationCancellationDto extends QuotationVersionDto {}
export class RejectQuotationDto extends QuotationVersionDto {
  @IsString()
  @MaxLength(MAX_QUOTATION_CANCELLATION_REASON_LENGTH)
  @Matches(/\S/u)
  declare reason: string;
}
export class CancelQuotationDto extends QuotationCancellationDto {
  @IsString()
  @MaxLength(1000)
  @Matches(/\S/u)
  declare reason: string;
}
export class AcknowledgeWarningsDto {
  @IsInt()
  @Min(1)
  declare version: number;
  @IsArray()
  @ArrayMaxSize(12000)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  declare warningKeys: string[];
}
export class UpdateSalesAgentDto {
  @IsInt()
  @Min(1)
  declare version: number;
  @ValidateIf((_o, v) => v !== null)
  @IsUUID()
  declare salesAgentId: string | null;
}
