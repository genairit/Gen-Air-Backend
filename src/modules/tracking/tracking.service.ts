import type {
  ITracking,
  ITrackingPlanRow,
  ITrackingTaskRow,
  ITrackingAgentRow,
  ITrackingMonthRow,
  ITrackingReasonRow,
  ITrackingPriceChange,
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
    const [
      tasks,
      quotations,
      plans,
      agents,
      months,
      cancelReasons,
      priceChanges,
    ] = await Promise.all([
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
      this.sequelize.query<ITrackingPlanRow>(
        `SELECT status, COUNT(*)::int AS count FROM (
            SELECT DISTINCT ON (project_id) status FROM engineering_drawings ORDER BY project_id, version DESC
          ) latest GROUP BY status ORDER BY count DESC`,
        { type: QueryTypes.SELECT },
      ),
      this.sequelize.query<ITrackingAgentRow>(
        `SELECT NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), '') AS name,
                COUNT(*)::int AS sent,
                COUNT(*) FILTER (WHERE q.status = 'approved')::int AS won
           FROM quotations q LEFT JOIN users u ON u.id = q.sales_agent_id
          WHERE q.deleted_at IS NULL AND q.kind = 'quote' AND q.status <> 'draft'
            AND ($from::date IS NULL OR (q.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= $from::date)
            AND ($to::date IS NULL OR (q.created_at AT TIME ZONE 'Asia/Jerusalem')::date <= $to::date)
          GROUP BY u.id, u.first_name, u.last_name ORDER BY sent DESC`,
        { type: QueryTypes.SELECT, bind },
      ),
      this.sequelize.query<ITrackingMonthRow>(
        `SELECT TO_CHAR(q.created_at AT TIME ZONE 'Asia/Jerusalem', 'YYYY-MM') AS month,
                COUNT(*)::int AS sent,
                COUNT(*) FILTER (WHERE q.status = 'approved')::int AS won
           FROM quotations q
          WHERE q.deleted_at IS NULL AND q.kind = 'quote' AND q.status <> 'draft'
            AND ($from::date IS NULL OR (q.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= $from::date)
            AND ($to::date IS NULL OR (q.created_at AT TIME ZONE 'Asia/Jerusalem')::date <= $to::date)
          GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
        { type: QueryTypes.SELECT, bind },
      ),
      this.sequelize.query<ITrackingReasonRow>(
        `SELECT COALESCE(NULLIF(TRIM(q.cancellation_history -> -1 ->> 'reason'), ''), 'לא צוין') AS reason,
                COUNT(*)::int AS count
           FROM quotations q
          WHERE q.deleted_at IS NULL AND q.status = 'cancelled'
            AND ($from::date IS NULL OR (q.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= $from::date)
            AND ($to::date IS NULL OR (q.created_at AT TIME ZONE 'Asia/Jerusalem')::date <= $to::date)
          GROUP BY 1 ORDER BY count DESC`,
        { type: QueryTypes.SELECT, bind },
      ),
      this.sequelize.query<ITrackingPriceChange>(
        `SELECT c.created_at AS at, c.summary, c.undone_at IS NOT NULL AS undone,
                NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), '') AS by
           FROM catalogue_price_changes c LEFT JOIN users u ON u.id = c.actor_id
          ORDER BY c.created_at DESC LIMIT 15`,
        { type: QueryTypes.SELECT },
      ),
    ]);

    return {
      tasks,
      quotations,
      plans,
      agents,
      months,
      cancelReasons,
      priceChanges,
    };
  }
}
