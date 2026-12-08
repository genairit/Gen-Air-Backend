import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import {
  hasPermission,
  assertPermissions,
} from '@Utilities/permission.utility';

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
import { TypedLogger } from '@Logger/logger.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ActivityLogRepository } from './activity-log.repository';
import { Project } from '@Modules/project/entities/project.entity';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

@Injectable()
export class ActivityLogService {
  private readonly logger = new TypedLogger(ActivityLogService.name);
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
      kind: 'note',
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
      kind: 'note',
      projectId: null,
      actorId: actor.id,
    });
  }

  /** Records an automatic event; a failure to log never fails the action that caused it. */
  async recordEvent(
    entityType: ActivityEntityType,
    entityId: string,
    text: string,
    actorId: string | null,
    projectId: string | null = null,
  ): Promise<void> {
    try {
      await this.record({
        text,
        actorId,
        entityId,
        projectId,
        entityType,
        kind: 'event',
      });
    } catch (error) {
      this.logger.warn({
        message: 'Activity event could not be recorded',
        error,
      });
    }
  }

  async updateNote(
    id: string,
    text: string,
    actor: IAuthorizedUser,
  ): Promise<void> {
    await this.ownedNote(id, actor);
    await this.activityLogRepository.updateText(
      id,
      text.slice(0, ACTIVITY_TEXT_MAX_LENGTH),
    );
  }

  async deleteNote(id: string, actor: IAuthorizedUser): Promise<void> {
    await this.ownedNote(id, actor);
    await this.activityLogRepository.remove(id);
  }

  /** Only hand-written notes change, by their author or a settings manager, with write access to the entity. */
  private async ownedNote(id: string, actor: IAuthorizedUser): Promise<void> {
    const entry = await this.activityLogRepository.findById(id);
    if (!entry || entry.kind !== 'note') {
      throw new NotFoundException('ההערה אינה זמינה');
    }
    const write =
      entry.entityType === ActivityEntityType.PROJECT
        ? PERMISSIONS.PROJECTS_UPDATE
        : ENTITY_LOG_RULES[entry.entityType as TEntityLogType]?.write;
    if (!write) {
      throw new NotFoundException('ההערה אינה זמינה');
    }
    assertPermissions(actor, write);
    if (
      entry.actorId !== actor.id &&
      !hasPermission(actor, PERMISSIONS.SETTINGS_MANAGE)
    ) {
      throw new ForbiddenException('אפשר לערוך רק הערות שכתבת');
    }
  }
}
