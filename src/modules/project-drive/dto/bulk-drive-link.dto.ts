import {
  IsUUID,
  IsArray,
  IsString,
  MaxLength,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';

const MAX_LINKS = 200;
const MAX_REFERENCE = 300;

export class DriveLinkItemDto {
  @IsUUID()
  declare projectId: string;

  @IsString()
  @MaxLength(MAX_REFERENCE)
  declare folderId: string;
}

export class BulkDriveLinkDto {
  @IsArray()
  @ArrayMaxSize(MAX_LINKS)
  @ValidateNested({ each: true })
  @Type(() => DriveLinkItemDto)
  declare links: DriveLinkItemDto[];
}
