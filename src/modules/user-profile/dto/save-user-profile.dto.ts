import {
  IsUrl,
  IsString,
  IsBoolean,
  MaxLength,
  IsOptional,
} from 'class-validator';

import { Trim } from '@Decorators/trim.decorator';
import { NullIfBlank } from '@Decorators/null-if-blank.decorator';

export class SaveUserProfileDto {
  @IsOptional()
  @NullIfBlank()
  @Trim()
  @IsString()
  @MaxLength(1000)
  declare signatureText?: string | null;

  @IsOptional()
  @NullIfBlank()
  @Trim()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  declare signatureImageUrl?: string | null;

  @IsBoolean()
  declare isConsultant: boolean;

  @IsBoolean()
  declare isQuoteApprover: boolean;

  @IsBoolean()
  declare isPlanApprover: boolean;
}
