import { Trim } from '@Decorators/trim.decorator';
import { IsString, MaxLength, IsNotEmpty } from 'class-validator';
import { ACTIVITY_TEXT_MAX_LENGTH } from '../constants/activity-log.constant';

export class UpdateActivityNoteDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACTIVITY_TEXT_MAX_LENGTH)
  declare text: string;
}
