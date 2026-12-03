import { Task } from '../entities/task.entity';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { Op, QueryTypes, Transaction } from 'sequelize';
import { User } from '@Modules/user/entities/user.entity';
import { ProviderNames } from '@Providers/database/provider-names';
import { PROTECTED_TASK_TYPES } from '../constants/task-type.constant';

export interface IFileOwner {
  name: string;
  owner: string | null;
  engineerId: string | null;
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
      `SELECT p.name, u.id AS "engineerId", nullif(concat_ws(' ',u.first_name,u.last_name),'') AS owner
       FROM projects p LEFT JOIN project_members m ON m.project_id=p.id AND m.role='engineer'
       LEFT JOIN users u ON u.id=m.user_id AND u.deleted_at IS NULL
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
}
