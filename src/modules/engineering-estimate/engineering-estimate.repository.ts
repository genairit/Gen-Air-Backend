import {
  decodeCursor,
  toCursorPage,
} from '@Utilities/cursor-pagination.utility';

import type {
  IEstimatePlan,
  IEstimateRecord,
  IEstimateListRow,
  IEstimateContents,
  IEstimateRevision,
  IStoredEstimatePlan,
  IEstimateReviewSnapshot,
} from './interfaces/engineering-estimate.interface';

import { Sequelize } from 'sequelize-typescript';
import { Injectable, Inject } from '@nestjs/common';
import { QueryTypes, Transaction } from 'sequelize';
import { ProviderNames } from '@Providers/database/provider-names';
import type { ICursorPage } from '@Interfaces/cursor-page.interface';

interface IEstimateListing {
  actorId: string;
  batchSize: number;
  canReview: boolean;
  projectId: string | null;
  canReadProjects: boolean;
  batchCursor: string | null;
}

const ESTIMATE_FIELDS = `id, name, project_id AS "projectId", created_by_id AS "createdById",
  version, updated_at AS "updatedAt", contents`;
const PLAN_FIELDS = `id, name, marked, mime_type AS "mimeType"`;

type TEstimateRow = Pick<
  IEstimateRecord,
  'id' | 'name' | 'projectId' | 'createdById' | 'version' | 'updatedAt'
> & {
  contents: Pick<
    IEstimateRecord,
    'scope' | 'setupStep' | 'areas' | 'questions'
  >;
};

const hydrate = ({ contents, ...row }: TEstimateRow): IEstimateRecord => ({
  ...row,
  ...contents,
});

@Injectable()
export class EngineeringEstimateRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async list(
    filters: IEstimateListing,
  ): Promise<ICursorPage<IEstimateListRow>> {
    const position = decodeCursor(filters.batchCursor);
    const { batchSize, actorId, canReview, canReadProjects } = filters;
    type TSummaryRow = Omit<IEstimateListRow, 'areas' | 'scope'> & {
      createdAt: Date;
      contents: IEstimateContents;
    };
    const rows = await this.sequelize.query<TSummaryRow>(
      `SELECT e.id, e.name, e.project_id AS "projectId", e.updated_at AS "updatedAt",
        e.updated_at AS "createdAt", e.contents,
        NULLIF(concat_ws(' ', u.first_name, u.last_name), '') AS "createdByName",
        pr.name AS "projectName",
        COALESCE(r.snapshot->>'subtotal', e.contents->'architectDraft'->'pricing'->>'subtotal') AS "snapshotSubtotal",
        CASE WHEN r.approved_at IS NOT NULL THEN 'approved'
             WHEN r.version IS NOT NULL THEN 'sketch' ELSE 'draft' END status
        FROM engineering_estimates e
        LEFT JOIN engineering_estimate_revisions r ON r.estimate_id=e.id AND r.version=e.version
        LEFT JOIN users u ON u.id=e.created_by_id
        LEFT JOIN projects pr ON pr.id=e.project_id AND pr.deleted_at IS NULL
        WHERE ($canReview OR e.created_by_id = $actorId)
          AND ($projectId::uuid IS NULL OR e.project_id = $projectId::uuid)
          AND (e.project_id IS NULL OR ($canReadProjects AND EXISTS (
            SELECT 1 FROM projects p WHERE p.id=e.project_id AND p.deleted_at IS NULL
          )))
          AND ($positionDate::timestamptz IS NULL OR (e.updated_at, e.id) < ($positionDate::timestamptz, $positionId::uuid))
        ORDER BY e.updated_at DESC, e.id DESC LIMIT $limit`,
      {
        bind: {
          actorId,
          canReview,
          canReadProjects,
          projectId: filters.projectId,
          limit: batchSize + 1,
          positionDate: position?.createdAt ?? null,
          positionId: position?.id ?? null,
        },
        type: QueryTypes.SELECT,
      },
    );
    const page = toCursorPage(rows, batchSize);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map(
        ({ createdAt, contents, ...item }): IEstimateListRow => {
          void createdAt;
          return { ...item, areas: contents.areas, scope: contents.scope };
        },
      ),
    };
  }

  async find(
    id: string,
    transaction?: Transaction,
  ): Promise<IEstimateRecord | null> {
    const rows = await this.sequelize.query<TEstimateRow>(
      `SELECT ${ESTIMATE_FIELDS} FROM engineering_estimates WHERE id = $id`,
      { bind: { id }, transaction, type: QueryTypes.SELECT },
    );
    const row = rows[0];
    return row ? hydrate(row) : null;
  }

  async insert(
    record: IEstimateRecord,
    transaction: Transaction,
  ): Promise<void> {
    const {
      id,
      name,
      createdById,
      projectId,
      version,
      updatedAt,
      ...contents
    } = record;
    await this.sequelize.query(
      `INSERT INTO engineering_estimates (id,name,created_by_id,project_id,version,updated_at,contents)
        VALUES ($id,$name,$createdById,$projectId,$version,$updatedAt,$contents::jsonb)`,
      {
        bind: {
          id,
          name,
          createdById,
          projectId,
          version,
          updatedAt,
          contents: JSON.stringify(contents),
        },
        transaction,
      },
    );
  }

  async update(
    record: IEstimateRecord,
    transaction: Transaction,
  ): Promise<void> {
    const {
      id,
      name,
      projectId,
      createdById,
      version,
      updatedAt,
      ...contents
    } = record;
    void createdById;
    await this.sequelize.query(
      `UPDATE engineering_estimates SET name=$name, project_id=$projectId,
        version=$version, updated_at=$updatedAt, contents=$contents::jsonb WHERE id=$id`,
      {
        bind: {
          id,
          name,
          projectId,
          version,
          updatedAt,
          contents: JSON.stringify(contents),
        },
        transaction,
      },
    );
  }

  plans(
    id: string,
    transaction?: Transaction,
    allowCopied = true,
  ): Promise<IEstimatePlan[]> {
    return this.sequelize.query<IEstimatePlan>(
      `SELECT ${PLAN_FIELDS} FROM engineering_estimate_plans WHERE estimate_id=$id AND ($allowCopied OR source_project_id IS NULL) ORDER BY created_at,id`,
      { bind: { id, allowCopied }, transaction, type: QueryTypes.SELECT },
    );
  }

  async getPlan(
    id: string,
    planId: string,
    transaction?: Transaction,
  ): Promise<IStoredEstimatePlan | null> {
    const rows = await this.sequelize.query<IStoredEstimatePlan>(
      `SELECT ${PLAN_FIELDS}, content,
        CASE WHEN source_project_id IS NULL THEN NULL
             ELSE jsonb_build_object('projectId',source_project_id,'fileId',source_drive_file_id)
        END source FROM engineering_estimate_plans WHERE estimate_id=$id AND id=$planId`,
      { bind: { id, planId }, transaction, type: QueryTypes.SELECT },
    );
    return rows[0] ?? null;
  }

  async hasCopiedPlans(id: string, transaction: Transaction): Promise<boolean> {
    const rows = await this.sequelize.query<{ found: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM engineering_estimate_plans WHERE estimate_id=$id AND source_project_id IS NOT NULL) found',
      { bind: { id }, transaction, type: QueryTypes.SELECT },
    );
    return rows[0]?.found ?? false;
  }

  async addPlan(
    estimateId: string,
    plan: IStoredEstimatePlan,
    transaction: Transaction,
  ): Promise<void> {
    const { source, ...file } = plan;
    await this.sequelize.query(
      `INSERT INTO engineering_estimate_plans (estimate_id,id,name,mime_type,marked,content,source_project_id,source_drive_file_id)
        VALUES ($estimateId,$id,$name,$mimeType,$marked,$content,$projectId,$fileId)`,
      {
        bind: {
          estimateId,
          ...file,
          projectId: source?.projectId ?? null,
          fileId: source?.fileId ?? null,
        },
        transaction,
      },
    );
  }

  async revision(
    id: string,
    version: number,
    transaction?: Transaction,
  ): Promise<IEstimateRevision | null> {
    const rows = await this.sequelize.query<IEstimateRevision>(
      `SELECT r.version, CASE WHEN r.approved_at IS NULL THEN 'sketch' ELSE 'approved' END status,
        r.snapshot, r.quotation_id AS "quotationId",
        (r.quotation_id IS NOT NULL AND q.id IS NULL) AS "quotationUnavailable"
        FROM engineering_estimate_revisions r
        LEFT JOIN quotations q ON q.id=r.quotation_id AND q.deleted_at IS NULL
        WHERE r.estimate_id=$id AND r.version=$version`,
      { bind: { id, version }, transaction, type: QueryTypes.SELECT },
    );
    return rows[0] ?? null;
  }

  async liveGeneratedQuotation(
    quotationId: string,
    projectId: string | null,
    transaction: Transaction,
  ): Promise<boolean> {
    const rows = await this.sequelize.query(
      'SELECT q.id FROM quotations q JOIN quotation_projects qp ON qp.quotation_id=q.id AND qp.is_primary WHERE q.id=$quotationId AND qp.project_id=$projectId AND q.deleted_at IS NULL',
      {
        bind: { quotationId, projectId },
        transaction,
        type: QueryTypes.SELECT,
      },
    );
    return rows.length > 0;
  }

  async addSketch(
    id: string,
    version: number,
    snapshot: IEstimateReviewSnapshot,
    pdf: Buffer,
    transaction: Transaction,
  ): Promise<void> {
    await this.sequelize.query(
      `INSERT INTO engineering_estimate_revisions (estimate_id,version,snapshot,sketch_pdf)
        VALUES ($id,$version,$snapshot::jsonb,$pdf) ON CONFLICT (estimate_id,version) DO NOTHING`,
      {
        bind: { id, version, snapshot: JSON.stringify(snapshot), pdf },
        transaction,
      },
    );
  }

  async addApprovedPlanRevision(
    record: {
      id: string;
      version: number;
      approverId: string;
      quotationId: string;
      snapshot: IEstimateReviewSnapshot;
    },
    transaction: Transaction,
  ): Promise<void> {
    await this.sequelize.query(
      `INSERT INTO engineering_estimate_revisions
        (estimate_id, version, snapshot, approved_at, approved_by_id, quotation_id)
        VALUES ($id,$version,$snapshot::jsonb,now(),$approverId,$quotationId)`,
      {
        bind: { ...record, snapshot: JSON.stringify(record.snapshot) },
        transaction,
      },
    );
  }

  async getSketch(
    id: string,
    version: number,
    transaction?: Transaction,
  ): Promise<Buffer | null> {
    const rows = await this.sequelize.query<{ pdf: Buffer }>(
      'SELECT sketch_pdf AS pdf FROM engineering_estimate_revisions WHERE estimate_id=$id AND version=$version',
      { bind: { id, version }, transaction, type: QueryTypes.SELECT },
    );
    return rows[0]?.pdf ?? null;
  }

  async approve(
    id: string,
    version: number,
    actorId: string,
    transaction: Transaction,
    generatedQuotationId: string | null = null,
  ): Promise<void> {
    await this.sequelize.query(
      `UPDATE engineering_estimate_revisions r SET approved_at=now(), approved_by_id=$actorId,
        quotation_id=(SELECT q.id FROM quotations q
          JOIN quotation_projects qp ON qp.quotation_id=q.id AND qp.is_primary
          WHERE q.id=$generatedQuotationId::uuid AND q.deleted_at IS NULL
            AND qp.project_id=(r.snapshot->>'projectId')::uuid
            AND q.customer_id=(r.snapshot->>'customerId')::uuid
            AND NOT EXISTS (SELECT 1 FROM engineering_estimate_revisions prior WHERE prior.quotation_id=q.id))
        WHERE r.estimate_id=$id AND r.version=$version AND r.approved_at IS NULL`,
      { bind: { id, version, actorId, generatedQuotationId }, transaction },
    );
  }

  async linkQuotation(
    id: string,
    version: number,
    quotationId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.sequelize.query(
      `UPDATE engineering_estimate_revisions SET quotation_id=$quotationId
        WHERE estimate_id=$id AND version=$version AND approved_at IS NOT NULL AND quotation_id IS NULL`,
      { bind: { id, version, quotationId }, transaction },
    );
  }
}
