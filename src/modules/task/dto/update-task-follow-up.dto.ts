import { IsDateString, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateTaskFollowUpDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  declare waitingFor: string;
  @IsDateString({ strict: true })
  declare followUpAt: string;
  @IsDateString({ strict: true })
  declare expectedUpdatedAt: string;
}
