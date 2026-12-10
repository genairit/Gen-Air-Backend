import {
  TASK_TYPES,
  PROTECTED_TASK_TYPES,
} from '../constants/task-type.constant';

import { Task } from '../entities/task.entity';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { Op, QueryTypes, Transaction } from 'sequelize';
import { User } from '@Modules/user/entities/user.entity';
import { ProviderNames } from '@Providers/database/provider-names';

/** Slots that can be started again once done: only their open task shows on the case. */
const OPEN_SLOT_TYPES = [TASK_TYPES.ORDER, TASK_TYPES.BOQ, TASK_TYPES.BILLING];

export interface IFileOwner {
  name: string;
  /** The handler's name: the file's case handler, else its building's, else the engineer on the team. */
  owner: string | null;
  /** The handler's user id (same resolution as `owner`). */
  engineerId: string | null;
  billingHandlerId: string | null;
  billingHandlerName: string | null;
}

export interface IQuoteSummary {
  id: string;
  sent: boolean;
  number: string;
  status: string;
  version: number;
  accepted: boolean;
  followUpAt: Date | null;
  recipient: string | null;
}
export interface IDrawingSummary {
  id: string;
  status: string;
  version: number;
  submitterId: string;
}

@Injectable()
export class EngineeringFileRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async owner(projectId: string, transaction?: Transaction) {
    const [row] = await this.sequelize.query<IFileOwner>(
      `SELECT p.name, u.id AS "engineerId", nullif(concat_ws(' ',u.first_name,u.last_name),'') AS owner,
              b.id AS "billingHandlerId", nullif(concat_ws(' ',b.first_name,b.last_name),'') AS "billingHandlerName"
       FROM projects p
       LEFT JOIN projects parent ON parent.id = p.parent_project_id
       LEFT JOIN project_members m ON m.project_id=p.id AND m.role='engineer'
       LEFT JOIN users u ON u.id = COALESCE(p.case_handler_id, parent.case_handler_id, m.user_id) AND u.deleted_at IS NULL
       LEFT JOIN users b ON b.id = COALESCE(p.billing_handler_id, parent.billing_handler_id) AND b.deleted_at IS NULL
       WHERE p.id=$projectId AND p.deleted_at IS NULL`,
      { bind: { projectId }, transaction, type: QueryTypes.SELECT },
    );
    return row ?? null;
  }

  slots(projectId: string, transaction?: Transaction) {
    return Task.findAll({
      where: {
        projectId,
        [Op.or]: [
          { taskType: { [Op.in]: PROTECTED_TASK_TYPES } },
          {
            taskType: { [Op.in]: OPEN_SLOT_TYPES },
            status: { [Op.ne]: 'completed' },
          },
          { isCaseGeneral: true },
        ],
      },
      include: [
        { model: User, as: 'assignee', attributes: ['firstName', 'lastName'] },
      ],
      transaction,
    });
  }

  apartmentProgress(
    buildingId: string,
    ids: string[],
    canDraw: boolean,
    canQuote: boolean,
  ) {
    return this.sequelize.query<{ id: string; milestone: string }>(
      `SELECT p.id, CASE WHEN d.status='complete' THEN 'complete' WHEN d.status IS NOT NULL THEN 'review'
        WHEN EXISTS (
          SELECT 1 FROM quotation_projects qp JOIN quotations q ON q.id=qp.quotation_id
          JOIN quotation_customer_deliveries cd ON cd.quotation_id=q.id AND cd.source_version=q.version
          WHERE $canQuote AND qp.is_primary AND qp.project_id=p.id AND q.deleted_at IS NULL AND q.status='approved' AND cd.accepted_at IS NOT NULL
        ) THEN 'order' ELSE 'quotation' END AS milestone
      FROM projects p LEFT JOIN LATERAL (
        SELECT status FROM engineering_drawings WHERE $canDraw AND project_id=p.id ORDER BY version DESC LIMIT 1
      ) d ON TRUE
      WHERE p.parent_project_id=$buildingId AND p.id=ANY($ids::uuid[]) AND p.deleted_at IS NULL`,
      { type: QueryTypes.SELECT, bind: { buildingId, ids, canDraw, canQuote } },
    );
  }

  async quotation(projectId: string) {
    const [quote] = await this.sequelize.query<IQuoteSummary>(
      `SELECT q.id, q.number, q.version, q.status,
              d.sent_at IS NOT NULL AS sent, d.accepted_at IS NOT NULL AS accepted, d.recipient, d.follow_up_at AS "followUpAt"
       FROM quotation_projects qp JOIN quotations q ON q.id = qp.quotation_id
       LEFT JOIN quotation_customer_deliveries d ON d.quotation_id = q.id
         AND d.source_version = q.version AND q.status = 'approved'
       WHERE qp.project_id = $projectId AND qp.is_primary AND q.deleted_at IS NULL AND q.status <> 'cancelled'
       ORDER BY accepted DESC, q.updated_at DESC, q.id LIMIT 1`,
      { bind: { projectId }, type: QueryTypes.SELECT },
    );
    return quote ?? null;
  }

  async drawing(projectId: string) {
    const [drawing] = await this.sequelize.query<IDrawingSummary>(
      'SELECT id, version, status, submitter_id AS "submitterId" FROM engineering_drawings WHERE project_id = $projectId ORDER BY version DESC LIMIT 1',
      { bind: { projectId }, type: QueryTypes.SELECT },
    );
    return drawing ?? null;
  }

  /** Whether a live user exists (a handler can only be a real employee). */
  async userExists(userId: string, transaction?: Transaction) {
    const rows = await this.sequelize.query(
      'SELECT 1 FROM users WHERE id = $userId AND deleted_at IS NULL',
      { bind: { userId }, transaction, type: QueryTypes.SELECT },
    );
    return rows.length > 0;
  }

  async setHandler(
    projectId: string,
    kind: 'case' | 'billing',
    userId: string | null,
    transaction?: Transaction,
  ) {
    const column = kind === 'case' ? 'case_handler_id' : 'billing_handler_id';
    await this.sequelize.query(
      `UPDATE projects SET ${column} = $userId, updated_at = now() WHERE id = $projectId AND deleted_at IS NULL`,
      { bind: { projectId, userId }, transaction },
    );
  }

  /** Open non-billing tasks of the file go to the new case handler (prototype setCaseHandler). */
  async reassignOpenTasks(
    projectId: string,
    userId: string,
    transaction?: Transaction,
  ) {
    const [, meta] = await this.sequelize.query(
      `UPDATE tasks SET assignee_id = $userId, updated_at = now()
        WHERE project_id = $projectId AND deleted_at IS NULL
          AND status <> 'completed' AND task_type <> 'billing'
          AND assignee_id IS DISTINCT FROM $userId`,
      { bind: { projectId, userId }, transaction },
    );
    return (meta as { rowCount?: number } | undefined)?.rowCount ?? 0;
  }
}
