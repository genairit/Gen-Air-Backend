import {
  ACTIVITY_LOG_MAX_ROWS,
  PROJECT_TIMELINE_MAX_ROWS,
} from './constants/activity-log.constant';

import {
  IEntityLogEntry,
  TActivityLogWrite,
  IActivityLogFilter,
} from './interfaces/activity-log.interface';

import { Injectable } from '@nestjs/common';
import { ActivityLog } from './entities/activity-log.entity';
import { QueryTypes, Transaction, WhereOptions } from 'sequelize';
import { IProjectTimelineEntry } from './interfaces/activity-log.interface';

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

  /** Entries of one entity with the actor's name, newest first. */
  async findEntityEntries(
    entityType: string,
    entityId: string,
  ): Promise<IEntityLogEntry[]> {
    const database = ActivityLog.sequelize;
    if (!database) {
      throw new Error('Activity log database unavailable');
    }

    return database.query<IEntityLogEntry>(
      `SELECT log.id, log.text, log.kind, log.actor_id AS "actorId", log.created_at AS "createdAt",
              NULLIF(TRIM(CONCAT(actor.first_name, ' ', actor.last_name)), '') AS "actorName"
         FROM activity_logs log
         LEFT JOIN users actor ON actor.id = log.actor_id
        WHERE log.entity_type = $entityType AND log.entity_id = $entityId
        ORDER BY log.created_at DESC
        LIMIT ${ACTIVITY_LOG_MAX_ROWS}`,
      { bind: { entityType, entityId }, type: QueryTypes.SELECT },
    );
  }

  findById(id: string): Promise<ActivityLog | null> {
    return ActivityLog.findByPk(id);
  }

  async updateText(id: string, text: string): Promise<void> {
    await ActivityLog.update({ text }, { where: { id } });
  }

  async remove(id: string): Promise<void> {
    await ActivityLog.destroy({ where: { id } });
  }

  /** Whether the row exists and is not deleted; the table name comes from a fixed whitelist. */
  async entityExists(table: string, id: string): Promise<boolean> {
    const database = ActivityLog.sequelize;
    if (!database) {
      throw new Error('Activity log database unavailable');
    }
    const rows = await database.query(
      `SELECT 1 FROM ${table} WHERE id = $id AND deleted_at IS NULL`,
      { bind: { id }, type: QueryTypes.SELECT },
    );

    return rows.length > 0;
  }

  /** Stage moves, task and quotation status changes and logged notes of one project, newest first. */
  async findProjectTimeline(
    projectId: string,
  ): Promise<IProjectTimelineEntry[]> {
    const database = ActivityLog.sequelize;
    if (!database) {
      throw new Error('Activity log database unavailable');
    }
    const person = (alias: string) =>
      `NULLIF(TRIM(CONCAT(${alias}.first_name, ' ', ${alias}.last_name)), '')`;

    return database.query<IProjectTimelineEntry>(
      `SELECT * FROM (
        SELECT 'stage:' || st.id AS id, st.created_at AS at, 'stage' AS kind,
               ${person('u')} AS "actorName", ts.name AS subject,
               fs.name AS "fromStatus", ts.name AS "toStatus"
          FROM project_stage_transitions st
          JOIN project_stages ts ON ts.id = st.to_stage_id
          LEFT JOIN project_stages fs ON fs.id = st.from_stage_id
          LEFT JOIN users u ON u.id = st.changed_by_id
         WHERE st.project_id = $projectId
        UNION ALL
        SELECT 'task:' || tt.id, tt.created_at, 'task', ${person('u')}, t.title,
               tt.from_status::text, tt.to_status::text
          FROM task_status_transitions tt
          JOIN tasks t ON t.id = tt.task_id AND t.deleted_at IS NULL
          LEFT JOIN users u ON u.id = tt.changed_by_id
         WHERE t.project_id = $projectId
        UNION ALL
        SELECT 'quotation:' || qe.id, qe.occurred_at, 'quotation', qe.actor_name, q.number,
               qe.from_status::text, qe.to_status::text
          FROM quotation_lifecycle_events qe
          JOIN quotations q ON q.id = qe.quotation_id AND q.deleted_at IS NULL
          JOIN quotation_projects qp ON qp.quotation_id = q.id
         WHERE qp.project_id = $projectId
        UNION ALL
        SELECT 'note:' || al.id, al.created_at, 'note', ${person('u')}, al.text, NULL, NULL
          FROM activity_logs al
          LEFT JOIN users u ON u.id = al.actor_id
         WHERE al.project_id = $projectId
      ) AS timeline
      ORDER BY at DESC
      LIMIT ${PROJECT_TIMELINE_MAX_ROWS}`,
      { type: QueryTypes.SELECT, bind: { projectId } },
    );
  }

  private buildWhere(filter: IActivityLogFilter): WhereOptions<ActivityLog> {
    return {
      ...(filter.entityType ? { entityType: filter.entityType } : {}),
      ...(filter.entityId ? { entityId: filter.entityId } : {}),
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
    };
  }
}
