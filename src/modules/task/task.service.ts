import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import {
  getDateInDays,
  isDueDateBeforeToday,
  getStartOfTodayInTimeZone,
} from '@Utilities/date.utility';

import {
  ITask,
  TTaskLink,
  ITaskCounts,
  ITaskFilter,
  TTaskLinkInput,
  ITaskUrgentEvent,
  IProtectedTaskSlot,
  TTaskUpdateAttributes,
} from './interfaces/task.interface';

import {
  isTaskLinkRequested,
  resolveTaskCustomerId,
} from './utilities/task-link.utility';

import {
  hasPermission,
  assertPermissions,
} from '@Utilities/permission.utility';

import {
  TaskStatusType,
  isAwaitingAnswer,
} from './constants/task-status.constant';

import { TaskRepository } from './task.repository';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { UserService } from '@Modules/user/user.service';
import { TASK_SORTS } from './constants/task-sort.constant';
import { GetTasksByFilterDto } from './dto/get-by-filter.dto';
import { Transaction, UniqueConstraintError } from 'sequelize';
import { ICursorPage } from '@Interfaces/cursor-page.interface';
import { toCursorBatch } from '@Utilities/cursor-batch.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectService } from '@Modules/project/project.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { isProtectedTaskType } from './utilities/task-type.utility';
import { TASK_TYPES, TaskType } from './constants/task-type.constant';
import { ENGINEERING_USER_ROLES } from '@Constants/user-role.constant';
import { UpdateTaskFollowUpDto } from './dto/update-task-follow-up.dto';
import { findChangedAssigneeId } from './utilities/task-assignee.utility';
import { EMPTY_TASK_STATUS_COUNTS } from './constants/task-status.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { TaskStatusTransitionRepository } from './task-status-transition.repository';
import { ITaskStatusTransition } from './interfaces/task-status-transition.interface';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

@Injectable()
export class TaskService {
  constructor(
    private readonly taskRepository: TaskRepository,
    private readonly taskStatusTransitionRepository: TaskStatusTransitionRepository,
    private readonly projectService: ProjectService,
    private readonly userService: UserService,
    private readonly transactions: DatabaseTransactionService,
    private readonly events: EventEmitter2,
  ) {}

  getById(id: string): Promise<ITask> {
    return this.requireDetailedTask(id);
  }

  async getProtectedForProject(
    projectId: string,
  ): Promise<IProtectedTaskSlot[]> {
    const tasks = await this.taskRepository.findProtectedForProject(projectId);
    return tasks.flatMap((task) =>
      isProtectedTaskType(task.taskType)
        ? [
            {
              id: task.id,
              taskType: task.taskType,
              available: task.deletedAt === null,
            },
          ]
        : [],
    );
  }

  getByFilter(
    filter: GetTasksByFilterDto,
    includeQueueQuotation = false,
  ): Promise<ICursorPage<ITask>> {
    const scopedFilter: ITaskFilter = {
      ...(includeQueueQuotation && { includeQueueQuotation }),
      sort: filter.sort ?? TASK_SORTS.DEFAULT,
      search: filter.search ?? null,
      projectId: filter.projectId ?? null,
      customerId: filter.customerId ?? null,
      status: filter.status ?? null,
      isUrgent: filter.isUrgent ?? null,
      assigneeId: filter.assigneeId ?? null,
      unassigned: filter.unassigned ?? null,
      taskType: filter.taskType ?? null,
    };
    return this.taskRepository.findByFilter(
      scopedFilter,
      toCursorBatch(filter),
    );
  }

  getMyTasks(
    filter: GetTasksByFilterDto,
    user: IAuthorizedUser,
  ): Promise<ICursorPage<ITask>> {
    return this.getByFilter(
      { ...filter, assigneeId: user.id },
      hasPermission(user, PERMISSIONS.QUOTATIONS_READ),
    );
  }

  getMyCounts(
    filter: GetTasksByFilterDto,
    user: IAuthorizedUser,
  ): Promise<ITaskCounts> {
    return this.getCounts(
      { ...filter, assigneeId: user.id },
      hasPermission(user, PERMISSIONS.QUOTATIONS_READ),
    );
  }

  async claim(id: string, user: IAuthorizedUser): Promise<ITask> {
    assertPermissions(user, PERMISSIONS.TASKS_CLAIM);
    await this.assertAssignableEngineer(user.id);
    return this.transactions.run(async (transaction) => {
      const task = await this.requireTask(id, transaction);
      if (task.assigneeId !== null) {
        throw new ConflictException('This task has already been assigned');
      }

      await this.taskRepository.update(
        id,
        { assigneeId: user.id },
        transaction,
      );
      return this.requireDetailedTask(id, transaction);
    });
  }

  getOverdueCountForProject(projectId: string): Promise<number> {
    return this.taskRepository.countOverdueForProject(
      projectId,
      getStartOfTodayInTimeZone(),
    );
  }

  async getCounts(
    filter: GetTasksByFilterDto,
    includeQueueQuotation = false,
  ): Promise<ITaskCounts> {
    const rows = await this.taskRepository.countByFilter({
      ...(includeQueueQuotation && { includeQueueQuotation }),
      search: null,
      projectId: filter.projectId ?? null,
      customerId: filter.customerId ?? null,
      assigneeId: filter.assigneeId ?? null,
      unassigned: filter.unassigned ?? null,
      taskType: filter.taskType ?? null,
      status: null,
      isUrgent: null,
    });
    return rows.reduce<ITaskCounts>(
      (counts, row) => ({
        total: counts.total + row.count,
        urgent: counts.urgent + (row.isUrgent ? row.count : 0),
        byStatus: {
          ...counts.byStatus,
          [row.status]: counts.byStatus[row.status] + row.count,
        },
      }),
      { total: 0, urgent: 0, byStatus: { ...EMPTY_TASK_STATUS_COUNTS } },
    );
  }

  async create(input: CreateTaskDto, creator: IAuthorizedUser): Promise<ITask> {
    assertPermissions(creator, PERMISSIONS.TASKS_CREATE);
    if (input.assigneeId != null) {
      assertPermissions(creator, PERMISSIONS.TASKS_ASSIGN);
    }

    this.assertDueDateNotPast(input.dueDate ?? null);
    if (input.status && !input.waitingFor?.trim()) {
      throw new BadRequestException('יש לציין ממי ממתינים לתשובה');
    }

    const link = this.requireTaskLink(input);
    await this.projectService.assertEditable(link.projectId ?? '');
    const taskType = input.taskType ?? TASK_TYPES.GENERAL;

    await Promise.all([
      this.assertLinkExists(link),
      this.assertAssignableEngineer(input.assigneeId ?? null),
    ]);

    const createdId = await this.createTask(input, creator, link, taskType);

    return this.requireDetailedTask(createdId);
  }

  private async createTask(
    input: CreateTaskDto,
    creator: IAuthorizedUser,
    link: TTaskLink,
    taskType: TaskType,
  ): Promise<string> {
    try {
      return await this.transactions.run(async (transaction) => {
        if (isProtectedTaskType(taskType)) {
          await this.transactions.lockKey(
            `project-task:${input.projectId}:${taskType}`,
            transaction,
          );
          const existing = await this.taskRepository.findProtectedForProject(
            input.projectId,
            transaction,
          );
          if (existing.some((task) => task.taskType === taskType)) {
            throw new ConflictException(
              'This project already has a task of this type',
            );
          }
        }

        const created = await this.taskRepository.create(
          {
            taskType,
            ...link,
            title: input.title.trim(),
            createdById: creator.id,
            assigneeId: input.assigneeId ?? null,
            description: input.description.trim(),
            dueDate: input.dueDate ? new Date(input.dueDate) : null,
            ...(input.status && {
              status: input.status,
              waitingFor: input.waitingFor?.trim() ?? null,
              followUpAt: getDateInDays(3),
            }),
          },
          transaction,
        );
        await this.taskStatusTransitionRepository.create(
          {
            taskId: created.id,
            fromStatus: null,
            toStatus: created.status,
            changedById: creator.id,
            changedByRole: creator.role,
          },
          transaction,
        );
        return created.id;
      });
    } catch (error) {
      if (
        isProtectedTaskType(taskType) &&
        error instanceof UniqueConstraintError
      ) {
        throw new ConflictException(
          'This project already has a task of this type',
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    input: UpdateTaskDto,
    user: IAuthorizedUser,
  ): Promise<ITask> {
    assertPermissions(user, PERMISSIONS.TASKS_UPDATE);
    if ('assigneeId' in input) {
      assertPermissions(user, PERMISSIONS.TASKS_ASSIGN);
    }

    this.assertDueDateNotPast(input.dueDate ?? null);
    const link = isTaskLinkRequested(input)
      ? this.requireTaskLink(input)
      : null;

    return this.transactions.run(async (transaction) => {
      const task = await this.requireTask(id, transaction);
      await this.assertTaskProjectEditable(task);
      this.assertTaskTypeUnchanged(task, input);
      this.assertProtectedLinkUnchanged(task, link);
      await Promise.all([
        this.assertLinkExists(link),
        this.assertAssignableEngineer(findChangedAssigneeId(task, input)),
      ]);
      const attributes: TTaskUpdateAttributes = {
        ...('title' in input && { title: input.title?.trim() }),
        ...link,
        ...('assigneeId' in input && { assigneeId: input.assigneeId ?? null }),
        ...(input.description && { description: input.description.trim() }),
        ...('dueDate' in input && {
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
        }),
      };
      await this.taskRepository.update(id, attributes, transaction);

      return this.requireDetailedTask(id, transaction);
    });
  }

  async updateStatus(
    id: string,
    status: TaskStatusType,
    user: IAuthorizedUser,
  ): Promise<ITask> {
    assertPermissions(user, PERMISSIONS.TASKS_STATUS_UPDATE);

    return this.transactions.run(async (transaction) => {
      const task = await this.requireTask(id, transaction);
      await this.assertTaskProjectEditable(task);

      if (task.status === status) {
        return this.requireDetailedTask(id, transaction);
      }

      const followUpAt = isAwaitingAnswer(status) ? getDateInDays(3) : null;
      await this.taskRepository.update(
        id,
        { status, waitingFor: null, followUpAt },
        transaction,
      );
      await this.taskStatusTransitionRepository.create(
        {
          taskId: id,
          toStatus: status,
          changedById: user.id,
          fromStatus: task.status,
          changedByRole: user.role,
        },
        transaction,
      );

      return this.requireDetailedTask(id, transaction);
    });
  }

  async updateFollowUp(
    id: string,
    input: UpdateTaskFollowUpDto,
    user: IAuthorizedUser,
  ): Promise<ITask> {
    assertPermissions(user, PERMISSIONS.TASKS_STATUS_UPDATE);
    this.assertDueDateNotPast(input.followUpAt);
    return this.transactions.run(async (transaction) => {
      const task = await this.requireTask(id, transaction);
      if (!isAwaitingAnswer(task.status)) {
        throw new ConflictException('המשימה כבר אינה ממתינה לתשובה או לאישור');
      }
      if (
        task.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()
      ) {
        throw new ConflictException(
          'המשימה השתנתה. יש לרענן אותה לפני עדכון המעקב',
        );
      }
      await this.taskRepository.update(
        id,
        {
          waitingFor: input.waitingFor.trim(),
          followUpAt: new Date(input.followUpAt),
        },
        transaction,
      );
      return this.requireDetailedTask(id, transaction);
    });
  }

  async getStatusTransitions(id: string): Promise<ITaskStatusTransition[]> {
    await this.requireTask(id);

    return this.taskStatusTransitionRepository.findByTask(id);
  }

  async updateUrgency(
    id: string,
    isUrgent: boolean,
    user: IAuthorizedUser,
  ): Promise<ITask> {
    assertPermissions(user, PERMISSIONS.TASKS_URGENCY_CHANGE);
    const result = await this.transactions.run(async (transaction) => {
      const previous = await this.requireTask(id, transaction);
      await this.assertTaskProjectEditable(previous);
      const becameUrgent = !previous.isUrgent && isUrgent;
      const audit = becameUrgent
        ? { urgencyMarkedById: user.id, urgencyMarkedAt: new Date() }
        : {};
      const clearedAudit = !isUrgent
        ? { urgencyMarkedById: null, urgencyMarkedAt: null }
        : {};
      await this.taskRepository.update(
        id,
        { isUrgent, ...audit, ...clearedAudit },
        transaction,
      );
      const task = await this.requireDetailedTask(id, transaction);

      return { task, becameUrgent };
    });
    if (result.becameUrgent) {
      const event: ITaskUrgentEvent = {
        taskId: result.task.id,
        projectId: result.task.projectId,
        customerId: resolveTaskCustomerId(result.task),
        assigneeId: result.task.assigneeId,
        changedById: user.id,
      };
      await this.events.emitAsync(DOMAIN_EVENTS.TASK_BECAME_URGENT, event);
    }
    return result.task;
  }

  async delete(id: string, user: IAuthorizedUser): Promise<void> {
    assertPermissions(user, PERMISSIONS.TASKS_DELETE);
    await this.transactions.run(async (transaction) => {
      const task = await this.requireTask(id, transaction);
      if (isProtectedTaskType(task.taskType) || task.isCaseGeneral) {
        throw new ConflictException(
          'Quotation and planning tasks cannot be deleted',
        );
      }
      await this.taskRepository.softDelete(id, transaction);
    });
  }

  /** A task of a finished (done) project is locked, like the rest of the file. */
  private async assertTaskProjectEditable(task: ITask): Promise<void> {
    if (task.projectId) {
      await this.projectService.assertEditable(task.projectId);
    }
  }

  private async requireTask(
    id: string,
    transaction?: Transaction,
  ): Promise<ITask> {
    const task = await this.taskRepository.findById(id, transaction);

    if (!task) {
      throw new NotFoundException(`Task ${id} was not found`);
    }

    return task;
  }

  private async requireDetailedTask(
    id: string,
    transaction?: Transaction,
  ): Promise<ITask> {
    const task = await this.taskRepository.findDetailedById(id, transaction);

    if (!task) {
      throw new NotFoundException(`Task ${id} was not found`);
    }

    return task;
  }

  private assertDueDateNotPast(dueDate: string | null): void {
    if (!dueDate) {
      return;
    }

    if (isDueDateBeforeToday(dueDate)) {
      throw new BadRequestException('Task due date cannot be in the past');
    }
  }

  private requireTaskLink(input: TTaskLinkInput): TTaskLink {
    if (!input.projectId || input.customerId != null) {
      throw new BadRequestException(
        'A task must belong to a project; its customer is resolved through the project',
      );
    }
    return { projectId: input.projectId, customerId: null };
  }

  private assertTaskTypeUnchanged(task: ITask, input: UpdateTaskDto): void {
    if (input.taskType != null && input.taskType !== task.taskType) {
      throw new BadRequestException('Task type cannot be changed');
    }
  }

  private assertProtectedLinkUnchanged(
    task: ITask,
    link: TTaskLink | null,
  ): void {
    const isChanged = link !== null && link.projectId !== task.projectId;
    if (
      (isProtectedTaskType(task.taskType) || task.isCaseGeneral) &&
      isChanged
    ) {
      throw new ConflictException(
        'Quotation and planning tasks cannot move to another project',
      );
    }
  }

  private async assertLinkExists(link: TTaskLink | null): Promise<void> {
    if (link?.projectId) {
      await this.projectService.getById(link.projectId);
    }
  }

  private async assertAssignableEngineer(
    assigneeId: string | null,
  ): Promise<void> {
    if (!assigneeId) {
      return;
    }

    const assignee = await this.userService.getById(assigneeId);

    if (
      !ENGINEERING_USER_ROLES.some((role) =>
        (assignee.assignedRoles ?? [assignee.role]).includes(role),
      )
    ) {
      throw new BadRequestException(
        'Tasks can be assigned only to engineering employees',
      );
    }
  }
}
