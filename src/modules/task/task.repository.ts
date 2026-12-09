import {
  ITaskFilter,
  ITaskCountRow,
  TTaskUpdateAttributes,
  TTaskCreationAttributes,
} from './interfaces/task.interface';

import {
  toTaskCursorPage,
  buildTaskCursorWhere,
} from './utilities/task-cursor.utility';

import {
  TASK_SEARCH_COLUMNS,
  TASK_COUNT_INCLUDES,
  TASK_DETAIL_INCLUDES,
  TASK_CUSTOMER_PRECEDENCE_COLUMNS,
} from './constants/task-include.constant';

import {
  QUEUE_STATUS_SQL,
  QUEUE_QUOTATION_SQL,
} from './constants/quotation-queue.constant';

import { literal } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { Task } from './entities/task.entity';
import { TASK_SORTS } from './constants/task-sort.constant';
import { TASK_ORDERS } from './constants/task-order.constant';
import { isTaskStatus } from './utilities/task-status.utility';
import { PROTECTED_TASK_TYPES } from './constants/task-type.constant';
import { Op, fn, col, where, Transaction, WhereOptions } from 'sequelize';
import { ICursorBatch, ICursorPage } from '@Interfaces/cursor-page.interface';
import { toContainsPattern, whereWhenPresent } from '@Utilities/query.utility';

@Injectable()
export class TaskRepository {
  findProtectedForProject(
    projectId: string,
    transaction?: Transaction,
  ): Promise<Task[]> {
    return Task.findAll({
      where: { projectId, taskType: { [Op.in]: PROTECTED_TASK_TYPES } },
      paranoid: false,
      transaction,
    });
  }

  findById(id: string, transaction?: Transaction): Promise<Task | null> {
    return Task.findByPk(id, {
      transaction,
      ...(transaction && { lock: transaction.LOCK.UPDATE }),
    });
  }

  findDetailedById(
    id: string,
    transaction?: Transaction,
  ): Promise<Task | null> {
    return Task.findByPk(id, { transaction, include: TASK_DETAIL_INCLUDES });
  }

  async findByFilter(
    filter: ITaskFilter,
    batch: ICursorBatch,
  ): Promise<ICursorPage<Task>> {
    const sort = filter.sort ?? TASK_SORTS.DEFAULT;
    const rows = await Task.findAll({
      ...(filter.includeQueueQuotation && {
        attributes: {
          include: [[literal(QUEUE_QUOTATION_SQL), 'queueQuotation']],
        },
      }),
      where: {
        [Op.and]: [
          ...this.buildFilterWhere(filter),
          ...buildTaskCursorWhere(batch.batchCursor, sort),
        ],
      },
      order: TASK_ORDERS[sort],
      include: TASK_DETAIL_INCLUDES,
      limit: batch.batchSize + 1,
    });
    return toTaskCursorPage(rows, { batchSize: batch.batchSize, sort });
  }

  countOverdueForProject(projectId: string, dueBefore: Date): Promise<number> {
    return Task.count({
      where: { projectId, dueDate: { [Op.lt]: dueBefore } },
    });
  }

  async countByFilter(filter: ITaskFilter): Promise<ITaskCountRow[]> {
    if (filter.includeQueueQuotation) {
      const groups = await Task.findAll({
        raw: true,
        attributes: [
          [literal(QUEUE_STATUS_SQL), 'queueStatus'],
          [col('Task.is_urgent'), 'queueUrgent'],
          [fn('COUNT', col('Task.id')), 'count'],
        ],
        where: { [Op.and]: this.buildFilterWhere(filter) },
        include: TASK_COUNT_INCLUDES,
        group: ['queueStatus', 'queueUrgent'],
      });
      return groups.flatMap((row) => {
        const count = Number(Reflect.get(row, 'count'));
        const status: unknown = Reflect.get(row, 'queueStatus');
        const urgent: unknown = Reflect.get(row, 'queueUrgent');
        return isTaskStatus(status) &&
          typeof urgent === 'boolean' &&
          Number.isFinite(count)
          ? [{ status, isUrgent: urgent, count }]
          : [];
      });
    }
    const rows = await Task.count({
      where: { [Op.and]: this.buildFilterWhere(filter) },
      include: TASK_COUNT_INCLUDES,
      group: ['status', 'isUrgent'],
    });
    return rows.flatMap((row) => {
      const status: unknown = row.status;
      const isUrgent: unknown = row.isUrgent;
      if (!isTaskStatus(status) || typeof isUrgent !== 'boolean') {
        return [];
      }
      return [{ status, isUrgent, count: Number(row.count) }];
    });
  }

  create(
    attributes: TTaskCreationAttributes,
    transaction?: Transaction,
  ): Promise<Task> {
    return Task.create(attributes, { transaction });
  }

  async update(
    id: string,
    attributes: TTaskUpdateAttributes,
    transaction?: Transaction,
  ): Promise<void> {
    await Task.update(attributes, { where: { id }, transaction });
  }

  async softDelete(id: string, transaction?: Transaction): Promise<void> {
    await Task.destroy({ where: { id }, transaction });
  }

  private buildFilterWhere(filter: ITaskFilter): WhereOptions<Task>[] {
    return [
      ...whereWhenPresent(filter.search, (search) =>
        this.buildSearchWhere(search),
      ),
      ...whereWhenPresent(filter.unassigned, (unassigned) => ({
        assigneeId: unassigned ? { [Op.is]: null } : { [Op.ne]: null },
      })),
      ...whereWhenPresent(filter.taskType, (taskType) => ({ taskType })),
      ...whereWhenPresent(filter.assigneeId, (assigneeId) => ({ assigneeId })),
      ...whereWhenPresent(filter.projectId, (projectId) => ({ projectId })),
      ...whereWhenPresent(filter.customerId, (customerId) =>
        this.buildCustomerWhere(customerId),
      ),
      ...whereWhenPresent(filter.status, (status) =>
        filter.includeQueueQuotation
          ? where(literal(QUEUE_STATUS_SQL), status)
          : { status },
      ),
      ...whereWhenPresent(filter.isUrgent, (isUrgent) => ({ isUrgent })),
    ];
  }

  private buildCustomerWhere(customerId: string): WhereOptions<Task> {
    const resolvedCustomerId = fn(
      'COALESCE',
      ...TASK_CUSTOMER_PRECEDENCE_COLUMNS.map((column) => col(column)),
    );

    return where(resolvedCustomerId, customerId);
  }

  private buildSearchWhere(search: string): WhereOptions<Task> {
    const pattern = toContainsPattern(search);

    return {
      [Op.or]: TASK_SEARCH_COLUMNS.map((column) => ({
        [column]: { [Op.iLike]: pattern },
      })),
    };
  }
}
