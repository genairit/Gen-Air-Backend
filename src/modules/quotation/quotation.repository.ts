import type {
  IQuotationLifecycleEvent,
  IQuotationLifecycleRecord,
} from './interfaces/quotation-lifecycle.interface';

import { Injectable } from '@nestjs/common';
import { Op, QueryTypes, Transaction } from 'sequelize';
import { Quotation } from './entities/quotation.entity';
import { toContainsPattern } from '@Utilities/query.utility';
import { QUOTATION_STATUS } from './constants/quotation.constant';
import type { IQuotation } from './interfaces/quotation.interface';
import { QUOTATION_QUERY } from './constants/quotation-query.constant';
import type { IQuotationCursor } from './interfaces/quotation-cursor.interface';
import { IQuotationCloneCommand } from './interfaces/quotation-clone-command.interface';
import type { IQuotationListFilter } from './interfaces/quotation-list-filter.interface';
import type { IQuotationStatusCounts } from './interfaces/quotation-status-counts.interface';

const protectedEstimate = (
  quoteColumn: 'a.quotation_id' | '$quotationId',
): string => `(
  EXISTS (SELECT 1 FROM engineering_estimate_revisions r WHERE r.quotation_id=${quoteColumn})
  OR EXISTS (SELECT 1 FROM engineering_estimates e WHERE e.id=${quoteColumn}
    AND (e.contents->'architectDraft'->>'version' IS DISTINCT FROM e.version::text
      OR EXISTS (SELECT 1 FROM engineering_estimate_revisions r WHERE r.estimate_id=e.id AND r.version=e.version)))
)`;

export interface IUnseenOrder {
  id: string;
  number: string;
  customerName: string;
  orderedAt: string | null;
  orderedBy: string | null;
  projectName: string | null;
}

@Injectable()
export class QuotationRepository {
  async appendLifecycleEvent(
    event: IQuotationLifecycleRecord,
    transaction: Transaction,
  ): Promise<void> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    await database.query(
      'INSERT INTO quotation_lifecycle_events(id,quotation_id,action,from_status,to_status,actor_id,actor_name,occurred_at,quotation_version,reason,evidence) VALUES ($id,$quotationId,$action,$fromStatus,$toStatus,$actorId,$actorName,$occurredAt,$quotationVersion,$reason,$evidence::jsonb)',
      {
        transaction,
        bind: { ...event, evidence: JSON.stringify(event.evidence) },
      },
    );
  }
  async lifecycleHistory(
    quotationId: string,
    transaction: Transaction,
  ): Promise<IQuotationLifecycleEvent[]> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    return database.query<IQuotationLifecycleEvent>(
      'SELECT id,quotation_id AS "quotationId",action,from_status AS "fromStatus",to_status AS "toStatus",actor_id AS "actorId",actor_name AS "actorName",occurred_at::text AS "occurredAt",quotation_version AS "quotationVersion",reason FROM quotation_lifecycle_events WHERE quotation_id=$quotationId ORDER BY quotation_version,id',
      { transaction, bind: { quotationId }, type: QueryTypes.SELECT },
    );
  }
  async findCloneCommand(
    command: Pick<IQuotationCloneCommand, 'actorId' | 'idempotencyKey'>,
    transaction: Transaction,
  ): Promise<Pick<
    IQuotationCloneCommand,
    'payloadHash' | 'quotationId'
  > | null> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    const [saved] = await database.query<
      Pick<IQuotationCloneCommand, 'payloadHash' | 'quotationId'>
    >(
      'SELECT payload_hash AS "payloadHash",quotation_id AS "quotationId" FROM quotation_clone_commands WHERE actor_id=$actorId AND idempotency_key=$idempotencyKey',
      { bind: command, transaction, type: QueryTypes.SELECT },
    );
    return saved ?? null;
  }
  async insertCloneCommand(
    command: IQuotationCloneCommand,
    transaction: Transaction,
  ): Promise<void> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    await database.query(
      'INSERT INTO quotation_clone_commands(actor_id,idempotency_key,payload_hash,quotation_id) VALUES ($actorId,$idempotencyKey,$payloadHash,$quotationId)',
      { bind: { ...command }, transaction },
    );
  }

  async architectDraft(
    projectId: string,
    transaction: Transaction,
  ): Promise<string | null> {
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    const [link] = await database.query<{ quotationId: string }>(
      `SELECT a.quotation_id AS "quotationId" FROM building_architect_quotations a
       JOIN quotations q ON q.id=a.quotation_id AND q.deleted_at IS NULL
       WHERE a.project_id=$projectId AND NOT ${protectedEstimate('a.quotation_id')}`,
      { bind: { projectId }, transaction, type: QueryTypes.SELECT },
    );
    return link?.quotationId ?? null;
  }

  async hasProtectedEstimate(
    quotationId: string,
    transaction: Transaction,
  ): Promise<boolean> {
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    const [row] = await database.query(
      `SELECT 1 WHERE ${protectedEstimate('$quotationId')}`,
      { bind: { quotationId }, transaction, type: QueryTypes.SELECT },
    );
    return Boolean(row);
  }

  async architectAnalysisBlocksReview(
    quotationId: string,
    version: number,
    transaction: Transaction,
  ): Promise<boolean> {
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    const [row] = await database.query(
      `SELECT 1 FROM building_architect_quotations a
        LEFT JOIN commercial_architect_intakes i USING(project_id)
        CROSS JOIN LATERAL (SELECT CASE WHEN a.estimate_id IS NULL THEN a.analysis_state
          ELSE jsonb_path_query_first(a.analysis_evidence, '$[*] ? (@.kind == "legacy-review")')->>'state' END AS state,
          CASE WHEN a.estimate_id IS NULL THEN a.analysis_evidence->0->'links'
          ELSE jsonb_path_query_first(a.analysis_evidence, '$[*] ? (@.kind == "legacy-review")')->'links' END AS links) legacy
        WHERE legacy.state IS NOT NULL AND ((legacy.state IN ('queued','running','failed','needs_information')
            AND a.quotation_id=$quotationId AND COALESCE(a.generated_quote_version,1)=$version)
          OR ((legacy.state <> 'ready' OR NOT COALESCE(
                legacy.links @> jsonb_build_array(jsonb_build_object('quotationId', $quotationId::text)),
                false
              )) AND EXISTS (
              SELECT 1 FROM jsonb_each(COALESCE(i.alternative_quotes, '{}'::jsonb)) option
              WHERE option.value->>'quotationId'=$quotationId::text
                AND (option.value->>'version')::integer=$version
            )))`,
      { bind: { quotationId, version }, transaction, type: QueryTypes.SELECT },
    );
    return Boolean(row);
  }

  async replaceArchitectDraft(
    projectId: string,
    quotationId: string,
    transaction: Transaction,
  ): Promise<void> {
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    await database.query(
      'UPDATE building_architect_quotations SET quotation_id=$quotationId,generated_quote_version=NULL WHERE project_id=$projectId',
      { bind: { projectId, quotationId }, transaction },
    );
  }

  async linkArchitectDraft(
    projectId: string,
    quotationId: string,
    fileIds: string[],
    transaction: Transaction,
  ): Promise<boolean> {
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    const [changed] = await database.query(
      `INSERT INTO building_architect_quotations(project_id, quotation_id, source_file_ids)
        VALUES ($projectId, $quotationId, $fileIds::text[])
        ON CONFLICT (project_id) DO UPDATE SET quotation_id=EXCLUDED.quotation_id, source_file_ids=EXCLUDED.source_file_ids,
          generated_quote_version=CASE WHEN building_architect_quotations.quotation_id=EXCLUDED.quotation_id
            THEN building_architect_quotations.generated_quote_version ELSE NULL END
        WHERE building_architect_quotations.quotation_id<>EXCLUDED.quotation_id
          OR NOT (building_architect_quotations.source_file_ids @> EXCLUDED.source_file_ids
                  AND building_architect_quotations.source_file_ids <@ EXCLUDED.source_file_ids) RETURNING project_id`,
      {
        bind: { projectId, quotationId, fileIds },
        transaction,
        type: QueryTypes.SELECT,
      },
    );
    return Boolean(changed);
  }

  findById(id: string, transaction?: Transaction): Promise<Quotation | null> {
    return Quotation.findByPk(id, {
      transaction,
      lock: transaction?.LOCK.UPDATE,
    });
  }
  async list(
    query: IQuotationListFilter,
    cursor: IQuotationCursor | null,
    transaction: Transaction,
  ): Promise<Quotation[]> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    return database.query(
      `SELECT q.*,c.name AS "customerName",p.name AS "projectName" ${QUOTATION_QUERY.JOINS} WHERE ${QUOTATION_QUERY.SEARCH} AND ${QUOTATION_QUERY.PROJECT_SCOPE} AND ($status::text IS NULL OR q.status=$status) AND ($mine::uuid IS NULL OR q.sales_agent_id=$mine OR q.created_by_id=$mine) AND ($archived::boolean OR q.archived_at IS NULL) AND ($followUp::boolean IS NOT TRUE OR (q.status='approved' AND q.kind='quote' AND EXISTS (SELECT 1 FROM quotation_customer_deliveries fd WHERE fd.quotation_id=q.id AND fd.source_version=(SELECT MAX(source_version) FROM quotation_customer_deliveries WHERE quotation_id=q.id) AND fd.accepted_at IS NULL AND fd.follow_up_at<=now()))) AND ($cursorDate::timestamptz IS NULL OR (q.updated_at,q.id)<($cursorDate::timestamptz,$cursorId::uuid)) ORDER BY q.updated_at DESC,q.id DESC LIMIT $limit`,
      {
        model: Quotation,
        mapToModel: true,
        transaction,
        bind: {
          projectId: query.projectId,
          status: query.status ?? null,
          mine: query.mineUserId ?? null,
          archived: query.archived ?? false,
          followUp: query.followUp ?? false,
          search: toContainsPattern((query.search ?? '').trim()),
          cursorDate: cursor?.updatedAt ?? null,
          cursorId: cursor?.id ?? null,
          limit: (query.batchSize ?? 20) + 1,
        },
      },
    );
  }
  async statusCounts(
    search: string,
    mineUserId: string | null = null,
    archived = false,
  ): Promise<IQuotationStatusCounts> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }

    const [counts] = await database.query<IQuotationStatusCounts>(
      `SELECT count(*)::integer AS "all", count(*) FILTER (WHERE q.status=$draft)::integer AS draft, count(*) FILTER (WHERE q.status=$review)::integer AS review, count(*) FILTER (WHERE q.status=$approved)::integer AS approved, count(*) FILTER (WHERE q.status=$cancelled)::integer AS cancelled, count(*) FILTER (WHERE q.status='approved' AND q.kind='quote' AND EXISTS (SELECT 1 FROM quotation_customer_deliveries fd WHERE fd.quotation_id=q.id AND fd.source_version=(SELECT MAX(source_version) FROM quotation_customer_deliveries WHERE quotation_id=q.id) AND fd.accepted_at IS NULL AND fd.follow_up_at<=now()))::integer AS "followUp" ${QUOTATION_QUERY.JOINS} WHERE ${QUOTATION_QUERY.SEARCH} AND ($mine::uuid IS NULL OR q.sales_agent_id=$mine OR q.created_by_id=$mine) AND ($archived::boolean OR q.archived_at IS NULL)`,
      {
        type: QueryTypes.SELECT,
        bind: {
          search: toContainsPattern(search.trim()),
          mine: mineUserId,
          archived,
          draft: QUOTATION_STATUS.DRAFT,
          review: QUOTATION_STATUS.REVIEW,
          approved: QUOTATION_STATUS.APPROVED,
          cancelled: QUOTATION_STATUS.CANCELLED,
        },
      },
    );
    return counts;
  }
  async customerStates(
    ids: string[],
    transaction: Transaction,
  ): Promise<Map<string, 'waiting' | 'accepted'>> {
    if (!ids.length) return new Map();
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    const rows = await database.query<{
      id: string;
      state: 'waiting' | 'accepted';
    }>(
      `SELECT q.id, CASE WHEN d.accepted_at IS NULL THEN 'waiting' ELSE 'accepted' END AS state
       FROM quotations q JOIN quotation_customer_deliveries d ON d.quotation_id=q.id AND d.source_version=q.version
       WHERE q.id=ANY($ids::uuid[]) AND q.status='approved' AND q.deleted_at IS NULL`,
      { bind: { ids }, type: QueryTypes.SELECT, transaction },
    );
    return new Map(rows.map((row) => [row.id, row.state]));
  }

  async countByProject(
    projectId: string,
    transaction: Transaction,
  ): Promise<number> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }

    const [counts] = await database.query<{ total: number }>(
      `SELECT count(*)::integer AS total ${QUOTATION_QUERY.JOINS} WHERE q.deleted_at IS NULL AND ${QUOTATION_QUERY.PROJECT_SCOPE}`,
      { type: QueryTypes.SELECT, transaction, bind: { projectId } },
    );
    return counts.total;
  }
  /** What a new quote's sale type starts from: the customer's latest sale type and whether the project is a building. */
  async saleTypeContext(
    customerId: string,
    projectId: string | null,
    transaction: Transaction,
  ): Promise<{
    lastSaleType: string | null;
    customerSaleType: string | null;
    isBuildingProject: boolean;
    developerPercent: string;
  }> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    const [row] = await database.query<{
      lastSaleType: string | null;
      customerSaleType: string | null;
      isBuildingProject: boolean | null;
      developerPercent: string | null;
    }>(
      `SELECT (SELECT sale_type FROM customers WHERE id = $customerId) AS "customerSaleType",
              (SELECT sale_type FROM quotations WHERE customer_id = $customerId AND sale_type IS NOT NULL
                ORDER BY updated_at DESC LIMIT 1) AS "lastSaleType",
              (SELECT p.parent_project_id IS NOT NULL OR COALESCE(pt.can_have_apartments, false)
                 FROM projects p LEFT JOIN project_types pt ON pt.id = p.project_type_id
                WHERE p.id = $projectId) AS "isBuildingProject",
              (SELECT LEAST(COALESCE(p.developer_profit_pct, parent.developer_profit_pct, 0), 99.99)::text
                 FROM projects p LEFT JOIN projects parent ON parent.id = p.parent_project_id
                WHERE p.id = $projectId) AS "developerPercent"`,
      { bind: { customerId, projectId }, type: QueryTypes.SELECT, transaction },
    );

    return {
      lastSaleType: row?.lastSaleType ?? null,
      customerSaleType: row?.customerSaleType ?? null,
      isBuildingProject: row?.isBuildingProject === true,
      developerPercent: row?.developerPercent ?? '0',
    };
  }

  /** Orders whose "new order" notice the billing department has not acknowledged yet. */
  async unseenOrders(): Promise<IUnseenOrder[]> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }

    return database.query<IUnseenOrder>(
      `SELECT q.id, q.number, q.ordered_at AS "orderedAt", c.name AS "customerName",
              p.name AS "projectName", q.issuer_name AS "orderedBy"
         FROM quotations q
         JOIN customers c ON c.id = q.customer_id
         LEFT JOIN quotation_projects qp ON qp.quotation_id = q.id AND qp.is_primary
         LEFT JOIN projects p ON p.id = qp.project_id
        WHERE q.kind = 'order' AND q.deleted_at IS NULL AND q.status <> 'cancelled'
          AND q.billing_notified_at IS NOT NULL AND q.billing_seen_at IS NULL
        ORDER BY q.ordered_at DESC LIMIT 100`,
      { type: QueryTypes.SELECT },
    );
  }

  /** The quote's own history (prototype "יומן"): every lifecycle step with who, when, version and reason. */
  /** A quotation of a finished project (prototype projDone: the project or its building is done) is locked. */
  async projectIsDone(id: string, transaction?: Transaction): Promise<boolean> {
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    const rows = await database.query(
      `SELECT 1 FROM quotation_projects qp
         JOIN projects p ON p.id = qp.project_id
         LEFT JOIN projects parent ON parent.id = p.parent_project_id
        WHERE qp.quotation_id = $id AND (p.phase = 'done' OR parent.phase = 'done') LIMIT 1`,
      { bind: { id }, type: QueryTypes.SELECT, transaction },
    );

    return rows.length > 0;
  }
  /** Archive / restore without touching the version: false when the quotation is missing or waits for review. */
  async setArchived(id: string, archived: boolean): Promise<boolean> {
    const database = Quotation.sequelize;
    if (!database) throw new Error('Quotation database unavailable');
    const [rows] = await database.query(
      `UPDATE quotations SET archived_at = CASE WHEN $archived::boolean THEN now() ELSE NULL END
        WHERE id = $id AND deleted_at IS NULL AND status <> 'review' RETURNING id`,
      { bind: { id, archived } },
    );

    return Array.isArray(rows) && rows.length > 0;
  }
  async lifecycleLog(id: string): Promise<IQuotationLogEntry[]> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }

    return database.query<IQuotationLogEntry>(
      `SELECT id, action, from_status AS "fromStatus", to_status AS "toStatus",
              actor_name AS "actorName", occurred_at AS "occurredAt",
              quotation_version AS version, reason
         FROM quotation_lifecycle_events
        WHERE quotation_id = $id ORDER BY occurred_at DESC, quotation_version DESC LIMIT 200`,
      { type: QueryTypes.SELECT, bind: { id } },
    );
  }

  async markBillingSeen(id: string, userId: string): Promise<boolean> {
    const database = Quotation.sequelize;
    if (!database) {
      throw new Error('Quotation database unavailable');
    }
    const [rows] = await database.query(
      `UPDATE quotations SET billing_seen_by = $userId, billing_seen_at = now()
        WHERE id = $id AND kind = 'order' AND billing_seen_at IS NULL
        RETURNING id`,
      { bind: { id, userId } },
    );

    return Array.isArray(rows) && rows.length > 0;
  }

  async nextNumber(prefix: string, transaction: Transaction): Promise<string> {
    const previous = await Quotation.findOne({
      where: { number: { [Op.like]: `${prefix}-%` } },
      order: [['number', 'DESC']],
      paranoid: false,
      transaction,
    });
    const next = previous ? Number(previous.number.split('-')[1]) + 1 : 1;
    return `${prefix}-${String(next).padStart(6, '0')}`;
  }
  create(
    attributes: Omit<IQuotation, 'createdAt' | 'updatedAt' | 'deletedAt'>,
    transaction: Transaction,
  ): Promise<Quotation> {
    return Quotation.create(attributes, { transaction });
  }
  async update(
    id: string,
    changes: Partial<IQuotation>,
    transaction: Transaction,
  ): Promise<void> {
    await Quotation.update(changes, { where: { id }, transaction });
  }
}

export type IQuotationLogEntry = {
  id: string;
  action: string;
  fromStatus: string;
  toStatus: string;
  actorName: string;
  occurredAt: string;
  version: number;
  reason: string | null;
};
