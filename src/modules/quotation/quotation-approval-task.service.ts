import { Injectable } from '@nestjs/common';
import { Quotation } from './entities/quotation.entity';
import { Task } from '@Modules/task/entities/task.entity';
import { Op, QueryTypes, type Transaction } from 'sequelize';
import { TaskRepository } from '@Modules/task/task.repository';
import { PERMISSIONS } from '@Constants/authorization.constant';
import type { UserRoleType } from '@Constants/user-role.constant';
import { QUOTATION_STATUS } from './constants/quotation.constant';
import type { TQuotationStatus } from './constants/quotation.constant';
import { TASK_TYPES } from '@Modules/task/constants/task-type.constant';
import { TASK_STATUSES } from '@Modules/task/constants/task-status.constant';
import { TaskStatusTransitionRepository } from '@Modules/task/task-status-transition.repository';

export interface IApprovalTaskQuotation {
  id: string;
  number: string;
  customerId: string;
  projectId: string | null;
}

export const approvalTaskTitle = (number: string): string =>
  `אישור הצעה ${number}`;

/**
 * Prototype qToApprove / qApprove / qReject: sending a quote for approval opens an urgent task for every approver,
 * and approving or returning it closes those tasks.
 */
@Injectable()
export class QuotationApprovalTaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly transitions: TaskStatusTransitionRepository,
  ) {}

  /** The quote's new status decides: review opens the approvers' tasks, anything else closes them. */
  async sync(
    quotation: IApprovalTaskQuotation,
    toStatus: TQuotationStatus,
    actor: { id: string; role: UserRoleType },
    transaction: Transaction,
  ): Promise<void> {
    if (toStatus === QUOTATION_STATUS.REVIEW) {
      await this.open(quotation, actor, transaction);
    } else {
      await this.close(quotation, actor, transaction);
    }
  }

  private async approvers(transaction: Transaction): Promise<string[]> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    const rows = await database.query<{ id: string }>(
      `SELECT DISTINCT ur.user_id AS id
         FROM user_roles ur
         JOIN role_permissions rp ON rp.role = ur.role
         JOIN users u ON u.id = ur.user_id AND u.deleted_at IS NULL
        WHERE rp.permission_key = $permission`,
      {
        type: QueryTypes.SELECT,
        bind: { permission: PERMISSIONS.QUOTATIONS_APPROVE },
        transaction,
      },
    );

    return rows.map((row) => row.id);
  }

  private async open(
    quotation: IApprovalTaskQuotation,
    actor: { id: string; role: UserRoleType },
    transaction: Transaction,
  ): Promise<void> {
    const title = approvalTaskTitle(quotation.number);
    const open = await Task.findAll({
      where: { title, status: { [Op.ne]: TASK_STATUSES.COMPLETED } },
      transaction,
    });
    const have = new Set(open.map((task) => task.assigneeId));
    for (const approverId of await this.approvers(transaction)) {
      if (have.has(approverId)) {
        continue;
      }
      const task = await this.tasks.create(
        {
          title,
          taskType: TASK_TYPES.GENERAL,
          description: 'ההצעה ממתינה לאישור',
          createdById: actor.id,
          assigneeId: approverId,
          customerId: quotation.projectId ? null : quotation.customerId,
          projectId: quotation.projectId,
          dueDate: null,
        },
        transaction,
      );
      await this.tasks.update(
        task.id,
        {
          isUrgent: true,
          urgencyMarkedById: actor.id,
          urgencyMarkedAt: new Date(),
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
  }

  private async close(
    quotation: IApprovalTaskQuotation,
    actor: { id: string; role: UserRoleType },
    transaction: Transaction,
  ): Promise<void> {
    const open = await Task.findAll({
      where: {
        title: approvalTaskTitle(quotation.number),
        status: { [Op.ne]: TASK_STATUSES.COMPLETED },
      },
      transaction,
    });
    for (const task of open) {
      await this.tasks.update(
        task.id,
        { status: TASK_STATUSES.COMPLETED },
        transaction,
      );
      await this.transitions.create(
        {
          taskId: task.id,
          fromStatus: task.status,
          toStatus: TASK_STATUSES.COMPLETED,
          changedById: actor.id,
          changedByRole: actor.role,
        },
        transaction,
      );
    }
  }
}
