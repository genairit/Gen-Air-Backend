import { Trim } from '@Decorators/trim.decorator';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { ACTIVITY_TEXT_MAX_LENGTH } from '../constants/activity-log.constant';

export class CreateActivityNoteDto {
  @IsUUID()
  declare projectId: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACTIVITY_TEXT_MAX_LENGTH)
  declare text: string;
}
