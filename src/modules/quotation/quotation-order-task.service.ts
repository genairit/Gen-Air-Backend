import { Injectable } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import { Task } from '@Modules/task/entities/task.entity';
import { TaskRepository } from '@Modules/task/task.repository';
import type { SaleTypeType } from './constants/sale-type.constant';
import { TASK_TYPES } from '@Modules/task/constants/task-type.constant';
import { orderPaymentStages } from './utilities/quotation-order.utility';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { TaskStatusTransitionRepository } from '@Modules/task/task-status-transition.repository';

const PLAN_DUE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface IOrderTaskContext {
  total: string;
  number: string;
  customerId: string;
  projectId: string | null;
  saleType: SaleTypeType | null;
}

/** Tasks that follow a new order: a planning task for the project, one billing task per payment stage. */
@Injectable()
export class QuotationOrderTaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly transitions: TaskStatusTransitionRepository,
  ) {}

  async open(
    order: IOrderTaskContext,
    actor: Pick<IAuthorizedUser, 'id' | 'role'>,
    transaction: Transaction,
  ): Promise<number> {
    const stages = orderPaymentStages(order.saleType, order.total);
    const planningExists = order.projectId
      ? (await Task.count({
          where: {
            projectId: order.projectId,
            taskType: TASK_TYPES.PLANNING,
          },
          paranoid: false,
          transaction,
        })) > 0
      : true;
    const specs = [
      ...(!planningExists
        ? [
            {
              taskType: TASK_TYPES.PLANNING,
              title: `תוכנית · הזמנה ${order.number}`,
              description: 'נפתחה עם ההזמנה',
              dueDate: new Date(Date.now() + PLAN_DUE_DAYS * DAY_MS),
            },
          ]
        : []),
      ...stages.map((stage, index) => ({
        taskType: TASK_TYPES.BILLING,
        title: `גבייה ${stage.pct}% · הזמנה ${order.number}`,
        description: `${stage.amount} ₪ כולל מע"מ – ${stage.text}`,
        dueDate: index === 0 ? new Date() : null,
      })),
    ];
    for (const spec of specs) {
      // a typed task belongs to a project alone (check constraint); without a project it is a general task
      const typed = order.projectId !== null;
      const task = await this.tasks.create(
        {
          ...spec,
          taskType: typed ? spec.taskType : TASK_TYPES.GENERAL,
          createdById: actor.id,
          customerId: typed ? null : order.customerId,
          assigneeId: null,
          projectId: order.projectId,
        },
        transaction,
      );
      await this.transitions.create(
        {
          taskId: task.id,
          fromStatus: null,
          toStatus: task.status,
          changedById: actor.id,
          changedByRole: actor.role,
        },
        transaction,
      );
    }

    return stages.length;
  }
}
