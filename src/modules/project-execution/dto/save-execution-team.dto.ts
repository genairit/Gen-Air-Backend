import { IsArray, IsUUID, ArrayMaxSize, ArrayUnique } from 'class-validator';

export class SaveExecutionTeamDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  declare userIds: string[];
}
