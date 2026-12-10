import {
  MAMAD_OPTIONS,
  PAY_WITH_OPTIONS,
  SPRINKLER_OPTIONS,
} from '../project-questionnaire.constant';

import { IsIn, IsString, MaxLength, IsOptional } from 'class-validator';

export class SaveProjectQuestionnaireDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  declare tenantChanges?: string;
  @IsOptional()
  @IsString()
  @MaxLength(200)
  declare lightingLowering?: string;
  @IsOptional()
  @IsIn(['', ...MAMAD_OPTIONS])
  declare mamad?: string;
  @IsOptional()
  @IsString()
  @MaxLength(100)
  declare standardBrand?: string;
  @IsOptional()
  @IsIn(['', ...PAY_WITH_OPTIONS])
  declare payWith?: string;
  @IsOptional()
  @IsString()
  @MaxLength(300)
  declare payHow?: string;
  @IsOptional()
  @IsIn(['', ...SPRINKLER_OPTIONS])
  declare sprinklers?: string;
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  declare special?: string;
  @IsOptional()
  @IsString()
  @MaxLength(100)
  declare coordinatorName?: string;
  @IsOptional()
  @IsString()
  @MaxLength(30)
  declare coordinatorPhone?: string;
}
