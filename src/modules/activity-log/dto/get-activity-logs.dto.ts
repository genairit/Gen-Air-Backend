import { IsEnum, IsUUID, IsOptional } from 'class-validator';
import { ActivityEntityType } from '../constants/activity-log.constant';

export class GetActivityLogsDto {
  @IsOptional()
  @IsEnum(ActivityEntityType)
  entityType?: ActivityEntityType;

  @IsOptional()
  @IsUUID()
  entityId?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;
}
