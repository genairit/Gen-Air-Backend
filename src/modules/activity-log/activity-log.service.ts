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
  ENTITY_LOG_RULES,
  type TEntityLogType,
} from './constants/activity-log.constant';

import {
  IActivityLog,
  IEntityLogEntry,
  TActivityLogWrite,
  IActivityLogFilter,
  IProjectTimelineEntry,
} from './interfaces/activity-log.interface';

import { Transaction } from 'sequelize';
import { assertPermissions } from '@Utilities/permission.utility';
import { ActivityLogRepository } from './activity-log.repository';
import { Project } from '@Modules/project/entities/project.entity';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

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

  /** History of a customer, quotation or task: logged notes and events, newest first. */
  async getEntityLog(
    entityType: TEntityLogType,
    entityId: string,
    actor: IAuthorizedUser,
  ): Promise<IEntityLogEntry[]> {
    assertPermissions(actor, ENTITY_LOG_RULES[entityType].read);

    return this.activityLogRepository.findEntityEntries(entityType, entityId);
  }

  async addEntityNote(
    entityType: TEntityLogType,
    entityId: string,
    text: string,
    actor: IAuthorizedUser,
  ): Promise<IActivityLog> {
    const rule = ENTITY_LOG_RULES[entityType];
    assertPermissions(actor, rule.write);
    if (
      !(await this.activityLogRepository.entityExists(rule.table, entityId))
    ) {
      throw new NotFoundException('הפריט אינו זמין');
    }

    return this.record({
      text,
      entityId,
      entityType,
      projectId: null,
      actorId: actor.id,
    });
  }
}
