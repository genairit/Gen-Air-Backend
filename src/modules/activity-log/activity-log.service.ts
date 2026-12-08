import {
  IActivityLog,
  TActivityLogWrite,
  IActivityLogFilter,
  IProjectTimelineEntry,
} from './interfaces/activity-log.interface';

import { Transaction } from 'sequelize';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ActivityLogRepository } from './activity-log.repository';
import { ACTIVITY_TEXT_MAX_LENGTH } from './constants/activity-log.constant';

@Injectable()
export class ActivityLogService {
  constructor(private readonly activityLogRepository: ActivityLogRepository) {}

  record(
    entry: TActivityLogWrite,
    transaction?: Transaction,
  ): Promise<IActivityLog> {
    return this.activityLogRepository.create(
      { ...entry, text: entry.text.slice(0, ACTIVITY_TEXT_MAX_LENGTH) },
      transaction,
    );
  }

  getProjectTimeline(projectId: string): Promise<IProjectTimelineEntry[]> {
    return this.activityLogRepository.findProjectTimeline(projectId);
  }

  getByFilter(filter: IActivityLogFilter): Promise<IActivityLog[]> {
    if (!filter.entityId && !filter.projectId) {
      throw new BadRequestException('Provide entityId or projectId');
    }

    return this.activityLogRepository.findByFilter(filter);
  }
}
