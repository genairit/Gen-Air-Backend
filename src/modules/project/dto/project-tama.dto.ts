import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class ProjectTamaDto {
  @ValidateIf((value: object) => 'isTama' in value)
  @IsBoolean()
  declare isTama?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  declare tamaNotes?: string | null;
}
