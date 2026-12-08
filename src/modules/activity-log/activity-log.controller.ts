import {
  IActivityLog,
  IProjectTimelineEntry,
} from './interfaces/activity-log.interface';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ActivityLogService } from './activity-log.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { GetActivityLogsDto } from './dto/get-activity-logs.dto';
import { Get, Query, Param, Controller, ParseUUIDPipe } from '@nestjs/common';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('activity-log')
@ApiBearerAuth()
@Controller('activity-log')
export class ActivityLogController {
  constructor(private readonly activityLogService: ActivityLogService) {}

  @Get('project/:projectId/timeline')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getProjectTimeline(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IProjectTimelineEntry[]> {
    return this.activityLogService.getProjectTimeline(projectId);
  }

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
