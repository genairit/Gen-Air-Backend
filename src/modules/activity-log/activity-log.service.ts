import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import {
  ActivityEntityType,
  ACTIVITY_TEXT_MAX_LENGTH,
} from './constants/activity-log.constant';

import {
  IActivityLog,
  TActivityLogWrite,
  IActivityLogFilter,
  IProjectTimelineEntry,
} from './interfaces/activity-log.interface';

import { Transaction } from 'sequelize';
import { ActivityLogRepository } from './activity-log.repository';
import { Project } from '@Modules/project/entities/project.entity';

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

  /** A free-text note on a project's timeline (the prototype's יומן entry). */
  async addProjectNote(
    projectId: string,
    text: string,
    actorId: string,
  ): Promise<IActivityLog> {
    if (!(await Project.findByPk(projectId, { attributes: ['id'] }))) {
      throw new NotFoundException('התיק אינו זמין');
    }

    return this.record({
      text,
      actorId,
      projectId,
      entityId: projectId,
      entityType: ActivityEntityType.PROJECT,
    });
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
