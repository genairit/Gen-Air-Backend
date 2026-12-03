import {
  IsArray,
  Matches,
  IsString,
  MaxLength,
  ArrayMaxSize,
  ArrayMinSize,
} from 'class-validator';

import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { UPLOAD_LIMITS } from '../constants/project-drive.constant';
import { GOOGLE_DRIVE_ID_PATTERN } from '@Constants/google-drive.constant';

export class ArchitectDraftRetryDto {
  @IsString()
  @MaxLength(FIELD_LENGTHS.DRIVE_ID)
  @Matches(GOOGLE_DRIVE_ID_PATTERN)
  declare folderId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(UPLOAD_LIMITS.MAX_FILES)
  @IsString({ each: true })
  @MaxLength(FIELD_LENGTHS.DRIVE_ID, { each: true })
  @Matches(GOOGLE_DRIVE_ID_PATTERN, { each: true })
  declare fileIds: string[];
}
