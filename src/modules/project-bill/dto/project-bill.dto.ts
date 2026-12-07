import {
  IsIn,
  Matches,
  IsString,
  MaxLength,
  IsOptional,
  IsNotEmpty,
  IsDateString,
} from 'class-validator';

import {
  PROJECT_BILL,
  type ProjectBillStatusType,
  PROJECT_BILL_STATUS_VALUES,
} from '../constants/project-bill.constant';

import { Trim } from '@Decorators/trim.decorator';

export class CreateProjectBillDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(PROJECT_BILL.DETAILS_MAX_LENGTH)
  declare details: string;

  @IsOptional()
  @IsDateString()
  declare billDate?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @Matches(PROJECT_BILL.AMOUNT_PATTERN)
  declare submittedAmount?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @Matches(PROJECT_BILL.AMOUNT_PATTERN)
  declare paidAmount?: string | null;

  @IsOptional()
  @IsIn(PROJECT_BILL_STATUS_VALUES)
  declare status?: ProjectBillStatusType;

  @IsOptional()
  @IsDateString()
  declare approvedAt?: string | null;

  @IsOptional()
  @IsDateString()
  declare paidAt?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(PROJECT_BILL.REFERENCE_MAX_LENGTH)
  declare dealNo?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(PROJECT_BILL.REFERENCE_MAX_LENGTH)
  declare taxInvoiceNo?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(PROJECT_BILL.REFERENCE_MAX_LENGTH)
  declare receiptNo?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(PROJECT_BILL.NOTES_MAX_LENGTH)
  declare notes?: string | null;
}
