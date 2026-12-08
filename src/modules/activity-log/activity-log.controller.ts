import {
  Get,
  Post,
  Body,
  Query,
  Param,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  IActivityLog,
  IProjectTimelineEntry,
} from './interfaces/activity-log.interface';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ActivityLogService } from './activity-log.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { GetActivityLogsDto } from './dto/get-activity-logs.dto';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import { CreateActivityNoteDto } from './dto/create-activity-note.dto';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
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

  @Post('note')
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  addNote(
    @Body() dto: CreateActivityNoteDto,
    @AuthenticatedUser() user: IUser,
  ): Promise<IActivityLog> {
    return this.activityLogService.addProjectNote(
      dto.projectId,
      dto.text,
      user.id,
    );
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
