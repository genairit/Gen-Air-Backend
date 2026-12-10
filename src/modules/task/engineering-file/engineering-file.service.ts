import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  TASK_TYPES,
  type TaskType,
  TASK_TYPE_LABELS,
} from '../constants/task-type.constant';

import { TaskRepository } from '../task.repository';
import { ChecklistItemDto } from './engineering-file.dto';
import { hasPermission } from '@Utilities/permission.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { TASK_STATUSES } from '../constants/task-status.constant';
import type { ICaseChecklistItem } from '../interfaces/task.interface';
import { EngineeringFileRepository } from './engineering-file.repository';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { TaskStatusTransitionRepository } from '../task-status-transition.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

@Injectable()
export class EngineeringFileService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly transitions: TaskStatusTransitionRepository,
    private readonly transactions: DatabaseTransactionService,
    private readonly files: EngineeringFileRepository,
  ) {}

  async summary(projectId: string, user: IAuthorizedUser) {
    const canDraw = [
      PERMISSIONS.DRIVE_READ,
      PERMISSIONS.EXECUTION_PLANS_READ,
    ].every((p) => hasPermission(user, p));
    const [project, tasks, quotation, drawing] = await Promise.all([
      this.files.owner(projectId),
      this.files.slots(projectId),
      hasPermission(user, PERMISSIONS.QUOTATIONS_READ)
        ? this.files.quotation(projectId)
        : null,
      canDraw ? this.files.drawing(projectId) : null,
    ]);
    if (!project) throw new NotFoundException('התיק לא נמצא');
    return {
      owner: project.owner,
      ownerId: project.engineerId,
      billingHandler: project.billingHandlerName,
      billingHandlerId: project.billingHandlerId,
      actions: {
        assignHandler: hasPermission(user, PERMISSIONS.TASKS_ASSIGN),
        start: hasPermission(user, PERMISSIONS.TASKS_CREATE),
        updateChecklist: hasPermission(user, PERMISSIONS.TASKS_UPDATE),
        submitDrawing:
          canDraw && hasPermission(user, PERMISSIONS.EXECUTION_PLANS_SUBMIT),
        approveDrawing:
          canDraw &&
          drawing?.submitterId !== user.id &&
          hasPermission(user, PERMISSIONS.EXECUTION_PLANS_APPROVE),
        editQuotation: hasPermission(user, PERMISSIONS.QUOTATIONS_UPDATE),
        approveQuotation: hasPermission(user, PERMISSIONS.QUOTATIONS_APPROVE),
      },
      quotation,
      drawing,
      milestone:
        drawing?.status === 'complete'
          ? 'complete'
          : drawing
            ? 'review'
            : quotation?.accepted
              ? 'order'
              : 'quotation',
      tasks: tasks.map((task) => ({
        id: task.id,
        type: task.taskType,
        status: task.status,
        owner: task.assignee
          ? [task.assignee.firstName, task.assignee.lastName].join(' ').trim()
          : null,
        waitingFor: task.waitingFor ?? null,
        followUpAt: task.followUpAt ?? null,
        checklist: task.caseChecklist ?? [],
      })),
    };
  }

  apartmentProgress(buildingId: string, ids: string[], user: IAuthorizedUser) {
    const canDraw = [
      PERMISSIONS.DRIVE_READ,
      PERMISSIONS.EXECUTION_PLANS_READ,
    ].every((permission) => hasPermission(user, permission));
    return this.files.apartmentProgress(
      buildingId,
      ids,
      canDraw,
      hasPermission(user, PERMISSIONS.QUOTATIONS_READ),
    );
  }

  async start(projectId: string, type: TaskType, user: IAuthorizedUser) {
    return this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        `project-task:${projectId}:${type}`,
        transaction,
      );
      const project = await this.files.owner(projectId, transaction);
      if (!project) throw new NotFoundException('התיק לא נמצא');
      const existing = (await this.files.slots(projectId, transaction)).find(
        (task) => task.taskType === type,
      );
      if (existing) return { id: existing.id };
      if (
        isProtectedType(type) &&
        (await this.tasks.findProtectedForProject(projectId, transaction)).some(
          (t) => t.taskType === type,
        )
      ) {
        throw new ConflictException('משימת התיק הועברה לארכיון');
      }
      const task = await this.tasks.create(
        {
          projectId,
          taskType: type,
          isCaseGeneral: type === TASK_TYPES.GENERAL,
          title: `${TASK_TYPE_LABELS[type]} — ${project.name}`,
          description: null,
          customerId: null,
          createdById: user.id,
          dueDate: null,
          assigneeId:
            type === TASK_TYPES.BILLING
              ? project.billingHandlerId
              : project.engineerId,
          status: TASK_STATUSES.IN_PROGRESS,
        },
        transaction,
      );
      await this.transitions.create(
        {
          taskId: task.id,
          fromStatus: null,
          toStatus: task.status,
          changedById: user.id,
          changedByRole: user.role,
        },
        transaction,
      );
      return { id: task.id };
    });
  }

  /** Sets the file's case handler (and moves its open tasks to them) or its billing person. */
  async setHandler(
    projectId: string,
    kind: 'case' | 'billing',
    userId: string | null,
  ) {
    return this.transactions.run(async (transaction) => {
      if (!(await this.files.owner(projectId, transaction)))
        throw new NotFoundException('התיק לא נמצא');
      if (userId && !(await this.files.userExists(userId, transaction)))
        throw new NotFoundException('העובד לא נמצא');
      await this.files.setHandler(projectId, kind, userId, transaction);
      const moved =
        kind === 'case' && userId
          ? await this.files.reassignOpenTasks(projectId, userId, transaction)
          : 0;
      return { moved };
    });
  }

  async putItem(
    projectId: string,
    taskId: string,
    itemId: string,
    input: ChecklistItemDto,
    actor: { id: string; name: string } | null = null,
  ) {
    return this.transactions.run(async (transaction) => {
      const task = await this.tasks.findById(taskId, transaction);
      if (!task || task.projectId !== projectId) throw new NotFoundException();
      const items = [...task.caseChecklist];
      const index = items.findIndex((item) => item.id === itemId);
      const previous = index < 0 ? null : items[index];
      const item: ICaseChecklistItem = {
        id: itemId,
        text: input.text.trim(),
        done: input.done,
        // Omitted keeps the stored value; null clears it.
        stage:
          input.stage === undefined ? (previous?.stage ?? null) : input.stage,
        due: input.due === undefined ? (previous?.due ?? null) : input.due,
        ...resolveItemDone(previous ?? null, input.done, actor),
      };
      if (index < 0) items.push(item);
      else items[index] = item;
      await task.update({ caseChecklist: items }, { transaction });
      return item;
    });
  }

  async deleteItem(projectId: string, taskId: string, itemId: string) {
    return this.transactions.run(async (transaction) => {
      const task = await this.tasks.findById(taskId, transaction);
      if (!task || task.projectId !== projectId) throw new NotFoundException();
      await task.update(
        {
          caseChecklist: task.caseChecklist.filter(
            (item) => item.id !== itemId,
          ),
        },
        { transaction },
      );
      return { id: itemId };
    });
  }
}

const isProtectedType = (type: TaskType) =>
  type === TASK_TYPES.QUOTATION || type === TASK_TYPES.PLANNING;

/** Who ticked an item and when: kept while it stays done, set on the tick, dropped on un-tick. */
const resolveItemDone = (
  previous: ICaseChecklistItem | null,
  done: boolean,
  actor: { id: string; name: string } | null,
): Partial<ICaseChecklistItem> => {
  if (!done) {
    return {};
  }
  if (previous?.done) {
    return {
      ...(previous.doneAt ? { doneAt: previous.doneAt } : {}),
      ...(previous.doneBy ? { doneBy: previous.doneBy } : {}),
    };
  }

  return {
    doneAt: new Date().toISOString().slice(0, 10),
    ...(actor ? { doneBy: actor.name } : {}),
  };
};
