import { Injectable } from '@nestjs/common';
import { TaskRepository } from '@Modules/task/task.repository';
import { TASK_TYPES } from '@Modules/task/constants/task-type.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { TaskStatusTransitionRepository } from '@Modules/task/task-status-transition.repository';

const DUE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A new BOQ opens its own task on the project (prototype: the "כתב כמויות" case slot). */
@Injectable()
export class BoqEstimateTaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly transitions: TaskStatusTransitionRepository,
  ) {}

  async open(
    projectId: string,
    name: string,
    user: Pick<IAuthorizedUser, 'id' | 'role'>,
  ): Promise<void> {
    const task = await this.tasks.create({
      taskType: TASK_TYPES.BOQ,
      title: `כתב כמויות · ${name}`,
      description: 'נפתח עם כתב הכמויות',
      dueDate: new Date(Date.now() + DUE_DAYS * DAY_MS),
      createdById: user.id,
      customerId: null,
      assigneeId: null,
      projectId,
    });
    await this.transitions.create({
      taskId: task.id,
      fromStatus: null,
      toStatus: task.status,
      changedById: user.id,
      changedByRole: user.role,
    });
  }
}
