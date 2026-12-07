import {
  TActivityLogWrite,
  IActivityLogFilter,
} from './interfaces/activity-log.interface';

import { Injectable } from '@nestjs/common';
import { Transaction, WhereOptions } from 'sequelize';
import { ActivityLog } from './entities/activity-log.entity';
import { ACTIVITY_LOG_MAX_ROWS } from './constants/activity-log.constant';

@Injectable()
export class ActivityLogRepository {
  create(
    values: TActivityLogWrite,
    transaction?: Transaction,
  ): Promise<ActivityLog> {
    return ActivityLog.create(values, { transaction });
  }

  findByFilter(filter: IActivityLogFilter): Promise<ActivityLog[]> {
    return ActivityLog.findAll({
      where: this.buildWhere(filter),
      order: [['createdAt', 'DESC']],
      limit: ACTIVITY_LOG_MAX_ROWS,
    });
  }

  private buildWhere(filter: IActivityLogFilter): WhereOptions<ActivityLog> {
    return {
      ...(filter.entityType ? { entityType: filter.entityType } : {}),
      ...(filter.entityId ? { entityId: filter.entityId } : {}),
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
    };
  }
}
