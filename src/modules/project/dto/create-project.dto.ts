import {
  IsUUID,
  IsArray,
  IsString,
  MaxLength,
  IsNotEmpty,
  IsOptional,
  ValidateNested,
} from 'class-validator';

import { IntersectionType } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import { ProjectLightingDto } from './project-lighting.dto';
import { ProjectTamaDto } from './project-tama.dto';
import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { ProjectIntakeDetailsDto } from './project-intake-details.dto';
import { ProjectCustomerDetailsDto } from './project-customer-details.dto';
import { LinkProjectContactDto } from '@Modules/project-contact/dto/link-project-contact.dto';
import { AssignProjectMemberDto } from '@Modules/project-member/dto/assign-project-member.dto';
import { DRIVE_FOLDER_LINK } from '@Modules/project-drive-link/constants/drive-folder-link.constant';

export class CreateProjectDto extends IntersectionType(
  IntersectionType(
    IntersectionType(ProjectCustomerDetailsDto, ProjectLightingDto),
    ProjectTamaDto,
  ),
  ProjectIntakeDetailsDto,
) {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(DRIVE_FOLDER_LINK.MAX_REFERENCE_LENGTH)
  declare existingDriveFolder?: string;

  @IsNotEmpty()
  @IsString()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @MaxLength(FIELD_LENGTHS.PROJECT_NAME)
  declare name: string;

  @IsNotEmpty()
  @IsUUID()
  declare projectTypeId: string;

  @IsUUID()
  declare customerId: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_LENGTHS.PROJECT_NOTES)
  declare notes?: string | null;

  @IsNotEmpty()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssignProjectMemberDto)
  declare members: AssignProjectMemberDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LinkProjectContactDto)
  declare contacts?: LinkProjectContactDto[];
}
