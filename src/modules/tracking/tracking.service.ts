import type {
  ITracking,
  ITrackingTaskRow,
  ITrackingQuotationRow,
} from './tracking.interface';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { GetTrackingDto } from './get-tracking.dto';
import { Inject, Injectable } from '@nestjs/common';
import { ProviderNames } from '@Providers/database/provider-names';

@Injectable()
export class TrackingService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  /** Open tasks per employee and type (urgent = flagged or due today or earlier) plus quotations per status. */
  async get(range: GetTrackingDto = {}): Promise<ITracking> {
    const bind = { from: range.from ?? null, to: range.to ?? null };
    const [tasks, quotations] = await Promise.all([
      this.sequelize.query<ITrackingTaskRow>(
        `SELECT t.assignee_id AS "assigneeId",
                NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), '') AS "assigneeName",
                t.task_type::text AS "taskType",
                COUNT(*)::int AS open,
                COUNT(*) FILTER (
                  WHERE t.is_urgent OR (t.due_date IS NOT NULL AND (t.due_date AT TIME ZONE 'Asia/Jerusalem')::date <= (now() AT TIME ZONE 'Asia/Jerusalem')::date)
                )::int AS urgent
           FROM tasks t
           LEFT JOIN users u ON u.id = t.assignee_id
          WHERE t.deleted_at IS NULL AND t.status::text <> 'completed'
            AND ($from::date IS NULL OR (t.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= $from::date)
            AND ($to::date IS NULL OR (t.created_at AT TIME ZONE 'Asia/Jerusalem')::date <= $to::date)
          GROUP BY t.assignee_id, u.first_name, u.last_name, t.task_type`,
        { type: QueryTypes.SELECT, bind },
      ),
      this.sequelize.query<ITrackingQuotationRow>(
        `SELECT status::text AS status, COUNT(*)::int AS count
           FROM quotations WHERE deleted_at IS NULL
            AND ($from::date IS NULL OR (created_at AT TIME ZONE 'Asia/Jerusalem')::date >= $from::date)
            AND ($to::date IS NULL OR (created_at AT TIME ZONE 'Asia/Jerusalem')::date <= $to::date)
          GROUP BY status ORDER BY count DESC`,
        { type: QueryTypes.SELECT, bind },
      ),
    ]);

    return { tasks, quotations };
  }
}
