import {
  Get,
  Body,
  Post,
  Param,
  Patch,
  Query,
  Delete,
  HttpCode,
  HttpStatus,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  ITask,
  ITaskCounts,
  IProtectedTaskSlot,
} from './interfaces/task.interface';

import {
  ITaskQuotationResult,
  ITaskQuotationContextResponse,
} from '@Modules/quotation/interfaces/task-quotation.interface';

import { TaskService } from './task.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { GetTasksByFilterDto } from './dto/get-by-filter.dto';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ICursorPage } from '@Interfaces/cursor-page.interface';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import { UpdateTaskUrgencyDto } from './dto/update-task-urgency.dto';
import { UpdateTaskFollowUpDto } from './dto/update-task-follow-up.dto';
import { QuotationService } from '@Modules/quotation/quotation.service';
import { CreateTaskQuotationDto } from './dto/create-task-quotation.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { ITaskStatusTransition } from './interfaces/task-status-transition.interface';
import { ActivityEntityType } from '@Modules/activity-log/constants/activity-log.constant';
import { ACTIVITY_EVENT_TEXT } from '@Modules/activity-log/constants/activity-event-text.constant';

@ApiTags('task')
@ApiBearerAuth()
@Controller('task')
export class TaskController {
  constructor(
    private readonly taskService: TaskService,
    private readonly quotations: QuotationService,
    private readonly activity: ActivityLogService,
  ) {}
  @Get(':id/quotations')
  @RequirePermissions(PERMISSIONS.TASKS_READ, PERMISSIONS.QUOTATIONS_READ)
  taskQuotations(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITaskQuotationContextResponse> {
    return this.quotations.taskQuotations(id, user);
  }
  @Post(':id/quotation')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.TASKS_READ, PERMISSIONS.QUOTATIONS_READ)
  createQuotation(
    @Body() input: CreateTaskQuotationDto,
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITaskQuotationResult> {
    void input;
    return this.quotations.createForTask(id, user);
  }
  @Get()
  @RequirePermissions(PERMISSIONS.TASKS_READ)
  getByFilter(
    @Query() filter: GetTasksByFilterDto,
  ): Promise<ICursorPage<ITask>> {
    return this.taskService.getByFilter(filter);
  }
  @Get('my-tasks')
  @RequirePermissions(PERMISSIONS.TASKS_READ)
  getMyTasks(
    @Query() filter: GetTasksByFilterDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ICursorPage<ITask>> {
    return this.taskService.getMyTasks(filter, user);
  }
  @Get('counts')
  @RequirePermissions(PERMISSIONS.TASKS_READ)
  getCounts(@Query() filter: GetTasksByFilterDto): Promise<ITaskCounts> {
    return this.taskService.getCounts(filter);
  }
  @Get('my-tasks/counts')
  @RequirePermissions(PERMISSIONS.TASKS_READ)
  getMyCounts(
    @Query() filter: GetTasksByFilterDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITaskCounts> {
    return this.taskService.getMyCounts(filter, user);
  }
  @Patch(':id/claim')
  @RequirePermissions(PERMISSIONS.TASKS_CLAIM)
  claim(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITask> {
    return this.taskService.claim(id, user);
  }
  @Get('project/:projectId/protected')
  @RequirePermissions(PERMISSIONS.TASKS_CREATE)
  getProtectedForProject(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IProtectedTaskSlot[]> {
    return this.taskService.getProtectedForProject(projectId);
  }
  @Get(':id')
  @RequirePermissions(PERMISSIONS.TASKS_READ)
  getById(@Param('id', ParseUUIDPipe) id: string): Promise<ITask> {
    return this.taskService.getById(id);
  }
  @Post()
  @RequirePermissions(PERMISSIONS.TASKS_CREATE)
  async create(
    @Body() input: CreateTaskDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITask> {
    const task = await this.taskService.create(input, user);
    await this.activity.recordEvent(
      ActivityEntityType.TASK,
      task.id,
      ACTIVITY_EVENT_TEXT.TASK_CREATED,
      user.id,
    );

    return task;
  }
  @Patch(':id/status')
  @RequirePermissions(PERMISSIONS.TASKS_STATUS_UPDATE)
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaskStatusDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITask> {
    return this.taskService.updateStatus(id, input.status, user);
  }

  @Patch(':id/follow-up')
  @RequirePermissions(PERMISSIONS.TASKS_STATUS_UPDATE)
  updateFollowUp(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaskFollowUpDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITask> {
    return this.taskService.updateFollowUp(id, input, user);
  }

  @Get(':id/transitions')
  @RequirePermissions(PERMISSIONS.TASKS_READ)
  getStatusTransitions(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ITaskStatusTransition[]> {
    return this.taskService.getStatusTransitions(id);
  }
  @Patch(':id/urgency')
  @RequirePermissions(PERMISSIONS.TASKS_URGENCY_CHANGE)
  updateUrgency(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaskUrgencyDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITask> {
    return this.taskService.updateUrgency(id, input.isUrgent, user);
  }
  @Patch(':id')
  @RequirePermissions(PERMISSIONS.TASKS_UPDATE)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaskDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<ITask> {
    return this.taskService.update(id, input, user);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.TASKS_DELETE)
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<void> {
    return this.taskService.delete(id, user);
  }
}
