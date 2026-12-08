import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { QueryTypes, type Transaction } from 'sequelize';
import { ProviderNames } from '@Providers/database/provider-names';
import type { DrawingStatus } from './engineering-drawing.constant';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { ActivityEntityType } from '@Modules/activity-log/constants/activity-log.constant';

const FOLLOW_UP_DAYS = 3;

interface IPlanTaskChange {
  text: string;
  waitingFor: string | null;
  status: 'completed' | 'sent_for_approval' | 'in_progress';
}

/** What an open plan task becomes when its plan reaches a status (prototype `syncPlanToTasks`). */
export const planTaskChange = (status: DrawingStatus): IPlanTaskChange => {
  if (status === 'executing') {
    return {
      status: 'completed',
      waitingFor: null,
      text: 'התוכנית נשלחה לביצוע – המשימה הושלמה',
    };
  }
  if (status === 'review') {
    return {
      status: 'sent_for_approval',
      waitingFor: null,
      text: 'התוכנית נשלחה לאישור מנהל',
    };
  }
  if (status === 'sent') {
    return {
      status: 'sent_for_approval',
      waitingFor: 'לקוח',
      text: 'התוכנית נשלחה ללקוח לאישור',
    };
  }

  return { status: 'in_progress', waitingFor: null, text: 'התוכנית התקדמה' };
};

/** A plan that moves on from the plan screen takes the open planning tasks of its project (or building) along. */
@Injectable()
export class PlanTaskSyncService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
    private readonly activity: ActivityLogService,
  ) {}

  async sync(
    projectId: string,
    status: DrawingStatus,
    actorId: string,
    transaction: Transaction,
  ): Promise<number> {
    const change = planTaskChange(status);
    const completing = change.status === 'completed';
    const waiting = change.status === 'sent_for_approval';
    const tasks = await this.sequelize.query<{
      id: string;
      projectId: string | null;
    }>(
      `UPDATE tasks t
          SET status = $status::text,
              waiting_for = $waitingFor,
              follow_up_at = CASE WHEN $waiting THEN now() + make_interval(days => $days) ELSE NULL END,
              updated_at = now()
        WHERE t.deleted_at IS NULL AND t.task_type = 'planning' AND t.status <> 'completed'
          AND (t.status <> $status::text OR t.waiting_for IS DISTINCT FROM $waitingFor::text)
          AND (t.project_id = $projectId
               OR t.project_id = (SELECT parent_project_id FROM projects WHERE id = $projectId))
          AND ($completing = false OR NOT EXISTS (
                SELECT 1 FROM (SELECT DISTINCT ON (d.project_id) d.status
                                 FROM engineering_drawings d
                                 JOIN projects p ON p.id = d.project_id
                                WHERE (p.id = t.project_id OR p.parent_project_id = t.project_id)
                                ORDER BY d.project_id, d.version DESC) latest
                 WHERE latest.status <> 'executing'))
        RETURNING t.id, t.project_id AS "projectId"`,
      {
        transaction,
        type: QueryTypes.SELECT,
        bind: {
          projectId,
          waiting,
          completing,
          days: FOLLOW_UP_DAYS,
          status: change.status,
          waitingFor: change.waitingFor,
        },
      },
    );
    for (const task of tasks) {
      await this.activity.recordEvent(
        ActivityEntityType.TASK,
        task.id,
        change.text,
        actorId,
        task.projectId,
      );
    }

    return tasks.length;
  }
}
