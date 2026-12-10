import {
  Get,
  Put,
  Body,
  Post,
  Param,
  Delete,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  StartSlotDto,
  SetHandlerDto,
  ChecklistItemDto,
  ApartmentProgressDto,
} from './engineering-file.dto';

import { PERMISSIONS } from '@Constants/authorization.constant';
import { EngineeringFileService } from './engineering-file.service';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@Controller('engineering-file/:projectId')
export class EngineeringFileController {
  constructor(private readonly files: EngineeringFileService) {}
  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ, PERMISSIONS.TASKS_READ)
  summary(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ) {
    return this.files.summary(projectId, user);
  }

  @Post('apartments/progress')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ, PERMISSIONS.TASKS_READ)
  apartmentProgress(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() body: ApartmentProgressDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ) {
    return this.files.apartmentProgress(projectId, body.ids, user);
  }

  @Post('slots')
  @RequirePermissions(
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.TASKS_READ,
    PERMISSIONS.TASKS_CREATE,
  )
  start(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() body: StartSlotDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ) {
    return this.files.start(projectId, body.type, user);
  }

  @Put('handler')
  @RequirePermissions(
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.TASKS_READ,
    PERMISSIONS.TASKS_ASSIGN,
  )
  setHandler(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() body: SetHandlerDto,
  ) {
    return this.files.setHandler(projectId, body.kind, body.userId ?? null);
  }

  @Delete('tasks/:taskId/checklist/:itemId')
  @RequirePermissions(
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.TASKS_READ,
    PERMISSIONS.TASKS_UPDATE,
  )
  deleteItem(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.files.deleteItem(projectId, taskId, itemId);
  }

  @Put('tasks/:taskId/checklist/:itemId')
  @RequirePermissions(
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.TASKS_READ,
    PERMISSIONS.TASKS_UPDATE,
  )
  putItem(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: ChecklistItemDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ) {
    return this.files.putItem(projectId, taskId, itemId, body, {
      id: user.id,
      name: [user.firstName, user.lastName].join(' ').trim(),
    });
  }
}
