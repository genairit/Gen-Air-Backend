import type {
  IProgressRow,
  IProjectProgress,
  IProgressOpenTask,
} from './project-progress.interface';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { ProviderNames } from '@Providers/database/provider-names';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TASK_STATUSES } from '../task/constants/task-status.constant';

const OPEN_TASKS_LIMIT = 12;

type TLatestRow = Omit<IProgressRow, 'latest'> & {
  latestTitle: string | null;
  latestType: string | null;
  latestAt: string | null;
  latestAssignee: string | null;
  latestStatus: IProgressOpenTask['status'] | null;
};

/** Per-apartment "what happened last" view of a building, plus its open tasks. */
@Injectable()
export class ProjectProgressService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async get(projectId: string): Promise<IProjectProgress> {
    const [project] = await this.sequelize.query<{ isBuilding: boolean }>(
      `SELECT parent_project_id IS NULL AS "isBuilding"
         FROM projects WHERE id = $id AND deleted_at IS NULL`,
      { type: QueryTypes.SELECT, bind: { id: projectId } },
    );
    if (!project) {
      throw new NotFoundException('הפרויקט לא נמצא');
    }
    const scope = `(p.id = $id OR p.parent_project_id = $id) AND p.deleted_at IS NULL`;
    const apartments = await this.sequelize.query<TLatestRow>(
      `SELECT p.id AS "projectId", p.name, p.customer_floor AS floor,
              p.customer_apartment AS apartment,
              (SELECT count(*)::int FROM tasks t
                WHERE t.project_id = p.id AND t.deleted_at IS NULL) AS "taskCount",
              l.title AS "latestTitle", l.task_type AS "latestType",
              l.updated_at AS "latestAt", l.status AS "latestStatus",
              u.first_name || ' ' || u.last_name AS "latestAssignee"
         FROM projects p
         LEFT JOIN LATERAL (
           SELECT t.title, t.task_type, t.updated_at, t.status, t.assignee_id
             FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL
            ORDER BY t.updated_at DESC LIMIT 1) l ON true
         LEFT JOIN users u ON u.id = l.assignee_id
        WHERE p.parent_project_id = $id AND p.deleted_at IS NULL
        ORDER BY p.customer_floor NULLS LAST, p.customer_apartment NULLS LAST, p.name`,
      { type: QueryTypes.SELECT, bind: { id: projectId } },
    );
    const openTasks = await this.sequelize.query<
      IProgressOpenTask & { total: number }
    >(
      `SELECT t.id, t.title, t.task_type AS "taskType", t.is_urgent AS "isUrgent",
              t.status, p.name AS "projectName",
              u.first_name || ' ' || u.last_name AS assignee,
              count(*) OVER ()::int AS total
         FROM tasks t JOIN projects p ON p.id = t.project_id
         LEFT JOIN users u ON u.id = t.assignee_id
        WHERE ${scope} AND t.deleted_at IS NULL AND t.status <> $completed
        ORDER BY t.is_urgent DESC, t.updated_at DESC LIMIT ${OPEN_TASKS_LIMIT}`,
      {
        type: QueryTypes.SELECT,
        bind: { id: projectId, completed: TASK_STATUSES.COMPLETED },
      },
    );

    return {
      rows: apartments.map((row) => ({
        name: row.name,
        floor: row.floor,
        projectId: row.projectId,
        apartment: row.apartment,
        taskCount: row.taskCount,
        latest:
          row.latestTitle === null ||
          row.latestType === null ||
          row.latestAt === null ||
          row.latestStatus === null
            ? null
            : {
                title: row.latestTitle,
                taskType: row.latestType,
                updatedAt: row.latestAt,
                assignee: row.latestAssignee,
                status: row.latestStatus,
              },
      })),
      openTasks: openTasks.map(({ total, ...task }) => {
        void total;

        return task;
      }),
      openTaskCount: openTasks[0]?.total ?? 0,
    };
  }
}
