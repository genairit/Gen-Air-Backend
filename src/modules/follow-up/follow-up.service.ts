import type {
  IFollowUps,
  IFollowUpNotice,
  IPlanFollowUpNotice,
  ITaskFollowUpNotice,
} from './follow-up.interface';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { ProviderNames } from '@Providers/database/provider-names';

/** A quotation nobody touched for this long, or that waited this long for the customer, is surfaced to its owner. */
export const FOLLOW_UP_DAYS = 3;

/** Plans still with us: not at the client (review / sent) and not handed to execution (prototype PLAN_OPEN_ST). */
export const OPEN_PLAN_STATUSES = [
  'planning',
  'ready',
  'returned',
  'accepted',
  'complete',
] as const;

/** Constant statuses, safe to inline (array bind parameters are not supported by the query layer). */
const OPEN_PLAN_SQL = OPEN_PLAN_STATUSES.map((status) => `'${status}'`).join(
  ', ',
);

@Injectable()
export class FollowUpService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  /** "Leave as a draft": the follow-up for this draft waits another few days. */
  async remindLater(quotationId: string, userId: string): Promise<boolean> {
    const [rows] = await this.sequelize.query(
      `UPDATE quotations SET remind_at = now() + make_interval(days => $days)
        WHERE id = $quotationId AND status = 'draft' AND deleted_at IS NULL
          AND COALESCE(sales_agent_id, created_by_id) = $userId
        RETURNING id`,
      { bind: { quotationId, userId, days: FOLLOW_UP_DAYS } },
    );

    return Array.isArray(rows) && rows.length > 0;
  }

  /** "Continue later": the plan's follow-up waits another few days (owner of the plan only). */
  async remindPlanLater(planId: string, userId: string): Promise<boolean> {
    const [rows] = await this.sequelize.query(
      `UPDATE engineering_drawings SET remind_at = now() + make_interval(days => $days)
        WHERE id = $planId AND submitter_id = $userId AND status IN (${OPEN_PLAN_SQL})
        RETURNING id`,
      {
        bind: {
          planId,
          userId,
          days: FOLLOW_UP_DAYS,
        },
      },
    );

    return Array.isArray(rows) && rows.length > 0;
  }

  /** The user's own quotations (sales agent, or creator when none is set) that need a nudge. */
  async forUser(userId: string): Promise<IFollowUps> {
    const quotations = await this.sequelize.query<IFollowUpNotice>(
      `SELECT * FROM (
         SELECT 'stale_draft' AS kind, q.id AS "quotationId", q.number,
                NULL::int AS "sourceVersion",
                c.name AS "customerName", q.updated_at AS since
           FROM quotations q LEFT JOIN customers c ON c.id = q.customer_id
          WHERE q.deleted_at IS NULL AND q.status = 'draft'
            AND COALESCE(q.sales_agent_id, q.created_by_id) = $userId
            AND COALESCE(q.remind_at, q.updated_at + make_interval(days => $days)) <= now()
         UNION ALL
         SELECT 'awaiting_customer', q.id, q.number, d.source_version, c.name, d.sent_at
           FROM quotations q
           JOIN quotation_customer_deliveries d ON d.quotation_id = q.id
           LEFT JOIN customers c ON c.id = q.customer_id
          WHERE q.deleted_at IS NULL AND q.status = 'approved'
            AND COALESCE(q.sales_agent_id, q.created_by_id) = $userId
            AND d.source_version = (SELECT MAX(source_version) FROM quotation_customer_deliveries WHERE quotation_id = q.id)
            AND d.accepted_at IS NULL AND d.follow_up_at <= now()
       ) notices ORDER BY since ASC`,
      {
        type: QueryTypes.SELECT,
        bind: { userId, days: FOLLOW_UP_DAYS },
      },
    );

    const tasks = await this.sequelize.query<ITaskFollowUpNotice>(
      `SELECT t.id AS "taskId", t.title, t.waiting_for AS "waitingFor",
              t.follow_up_at AS since, p.name AS "projectName"
         FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
        WHERE t.deleted_at IS NULL AND t.assignee_id = $userId
          AND t.status = 'waiting_for_response' AND t.follow_up_at <= now()
        ORDER BY t.follow_up_at ASC`,
      { type: QueryTypes.SELECT, bind: { userId } },
    );

    const [{ count }] = await this.sequelize.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM quotations q
        WHERE q.deleted_at IS NULL AND q.status = 'draft'
          AND COALESCE(q.sales_agent_id, q.created_by_id) = $userId`,
      { type: QueryTypes.SELECT, bind: { userId } },
    );

    const plans = await this.sequelize.query<IPlanFollowUpNotice>(
      `SELECT * FROM (
         SELECT DISTINCT ON (d.project_id) d.id AS "planId", d.project_id AS "projectId",
                p.name AS "projectName", d.status,
                COALESCE(d.remind_at, (d.events -> -1 ->> 'at')::timestamptz) AS since,
                COALESCE(d.remind_at, (d.events -> -1 ->> 'at')::timestamptz
                         + make_interval(days => $days)) AS due,
                d.submitter_id
           FROM engineering_drawings d
           JOIN projects p ON p.id = d.project_id AND p.deleted_at IS NULL
          ORDER BY d.project_id, d.version DESC
       ) latest
        WHERE latest.submitter_id = $userId AND latest.status IN (${OPEN_PLAN_SQL})
          AND latest.due <= now()
        ORDER BY latest.since ASC`,
      {
        type: QueryTypes.SELECT,
        bind: { userId, days: FOLLOW_UP_DAYS },
      },
    );

    return { quotations, tasks, plans, openDrafts: count };
  }
}
