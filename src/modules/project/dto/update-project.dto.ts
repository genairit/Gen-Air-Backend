import {
  IsIn,
  IsUUID,
  IsArray,
  IsString,
  IsBoolean,
  MaxLength,
  IsNotEmpty,
  IsOptional,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  PROJECT_PHASE_VALUES,
  type ProjectPhaseType,
} from '../constants/project-phase.constant';

import { Trim } from '@Decorators/trim.decorator';
import { IntersectionType } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import { ProjectLightingDto } from './project-lighting.dto';
import { ProjectTamaDto } from './project-tama.dto';
import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { ProjectIntakeDetailsDto } from './project-intake-details.dto';
import { ProjectCustomerDetailsDto } from './project-customer-details.dto';
import { BuildingDeveloperOrderDto } from './building-developer-order.dto';
import { ApartmentCommercialDetailsDto } from './apartment-commercial-details.dto';
import { LinkProjectContactDto } from '@Modules/project-contact/dto/link-project-contact.dto';
import { AssignProjectMemberDto } from '@Modules/project-member/dto/assign-project-member.dto';

export class UpdateProjectDto extends IntersectionType(
  IntersectionType(ProjectCustomerDetailsDto, ProjectIntakeDetailsDto),
  IntersectionType(
    IntersectionType(ApartmentCommercialDetailsDto, BuildingDeveloperOrderDto),
    IntersectionType(ProjectLightingDto, ProjectTamaDto),
  ),
) {
  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @MaxLength(FIELD_LENGTHS.PROJECT_NAME)
  declare name?: string;

  @IsOptional()
  @IsUUID()
  declare projectTypeId?: string;

  @ValidateIf((changes: object) => 'customerId' in changes)
  @IsUUID()
  declare customerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.PROJECT_NOTES)
  declare notes?: string | null;

  @ValidateIf((_changes, value) => value != null)
  @IsIn(PROJECT_PHASE_VALUES)
  declare phase?: ProjectPhaseType | null;

  @IsOptional()
  @IsUUID()
  declare stageId?: string;

  @IsOptional()
  @IsString()
  @Trim()
  @MaxLength(FIELD_LENGTHS.TRANSITION_NOTE)
  declare stageNote?: string;

  @ValidateIf((changes: object) => 'hasOwnTeam' in changes)
  @IsBoolean()
  declare hasOwnTeam?: boolean;

  @IsOptional()
  @IsUUID()
  declare engineerUserId?: string | null;

  @ValidateIf((changes: object) => 'hasOwnLighting' in changes)
  @IsBoolean()
  declare hasOwnLighting?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssignProjectMemberDto)
  declare members?: AssignProjectMemberDto[];

  @ValidateIf((changes: object) => 'contacts' in changes)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LinkProjectContactDto)
  declare contacts?: LinkProjectContactDto[];
}
