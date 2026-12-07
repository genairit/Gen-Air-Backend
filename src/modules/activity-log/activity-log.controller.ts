import { Get, Query, Controller } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ActivityLogService } from './activity-log.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { GetActivityLogsDto } from './dto/get-activity-logs.dto';
import { IActivityLog } from './interfaces/activity-log.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('activity-log')
@ApiBearerAuth()
@Controller('activity-log')
export class ActivityLogController {
  constructor(private readonly activityLogService: ActivityLogService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getByFilter(@Query() query: GetActivityLogsDto): Promise<IActivityLog[]> {
    return this.activityLogService.getByFilter({
      entityType: query.entityType ?? null,
      entityId: query.entityId ?? null,
      projectId: query.projectId ?? null,
    });
  }
}
