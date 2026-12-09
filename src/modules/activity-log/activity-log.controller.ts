import {
  Get,
  Post,
  Body,
  Patch,
  Query,
  Param,
  Delete,
  HttpCode,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  ENTITY_LOG_TYPES,
  type TEntityLogType,
} from './constants/activity-log.constant';

import {
  IActivityLog,
  IEntityLogEntry,
  IProjectTimelineEntry,
} from './interfaces/activity-log.interface';

import { ParseEnumPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ActivityLogService } from './activity-log.service';
import { UpdateActivityNoteDto } from './dto/update-note.dto';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { GetActivityLogsDto } from './dto/get-activity-logs.dto';
import { CreateEntityNoteDto } from './dto/create-entity-note.dto';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import { CreateActivityNoteDto } from './dto/create-activity-note.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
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

  @Get('entity/:entityType/:entityId')
  @RequirePermissions()
  getEntityLog(
    @Param('entityType', new ParseEnumPipe(ENTITY_LOG_TYPES))
    entityType: TEntityLogType,
    @Param('entityId', ParseUUIDPipe) entityId: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IEntityLogEntry[]> {
    return this.activityLogService.getEntityLog(entityType, entityId, user);
  }

  @Post('entity-note')
  @RequirePermissions()
  addEntityNote(
    @Body() dto: CreateEntityNoteDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IActivityLog> {
    return this.activityLogService.addEntityNote(
      dto.entityType,
      dto.entityId,
      dto.text,
      user,
    );
  }

  @Patch(':id')
  @HttpCode(204)
  @RequirePermissions()
  updateNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateActivityNoteDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<void> {
    return this.activityLogService.updateNote(id, dto.text, user);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions()
  deleteNote(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<void> {
    return this.activityLogService.deleteNote(id, user);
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
