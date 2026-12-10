import type {
  PlanReview,
  DrawingEvent,
  DrawingListEntry,
  EngineeringDrawing,
} from './engineering-drawing.constant';

import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { QueryTypes, Transaction } from 'sequelize';
import { ProviderNames } from '@Providers/database/provider-names';

const FIELDS = `id, version, status, file_name AS "fileName", drive_id AS "driveId",
 drive_version AS "driveVersion", submitter_id AS "submitterId", quotation_id AS "quotationId",
 quotation_version AS "quotationVersion", checklist, events, files,
 file_history AS "fileHistory", checks, review, client_snapshot AS "clientSnapshot",
 exec_snapshot AS "execSnapshot", drive_drift AS "driveDrift", drift_acks AS "driftAcks", sends`;

/** Columns a transition or a sync may change besides the status, with their database names. */
const PATCH_COLUMNS = {
  files: 'files',
  fileHistory: 'file_history',
  checks: 'checks',
  review: 'review',
  clientSnapshot: 'client_snapshot',
  execSnapshot: 'exec_snapshot',
  driveDrift: 'drive_drift',
  driftAcks: 'drift_acks',
  sends: 'sends',
} as const;
export type DrawingPatch = Partial<
  Pick<EngineeringDrawing, keyof typeof PATCH_COLUMNS>
>;
@Injectable()
export class EngineeringDrawingRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly db: Sequelize,
  ) {}

  listLatestPerProject(): Promise<DrawingListEntry[]> {
    return this.db.query<DrawingListEntry>(
      `SELECT DISTINCT ON (d.project_id) d.id, d.project_id AS "projectId",
        p.name AS "projectName", p.parent_project_id AS "parentProjectId",
        parent.name AS "parentProjectName",
        (d.drive_drift IS NOT NULL) AS "hasDrift",
        d.status, d.version,
        TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS "submitterName",
        (d.events -> -1 ->> 'at') AS "updatedAt"
      FROM engineering_drawings d
      JOIN projects p ON p.id = d.project_id AND p.deleted_at IS NULL
      LEFT JOIN projects parent ON parent.id = p.parent_project_id
      LEFT JOIN users u ON u.id = d.submitter_id
      ORDER BY d.project_id, d.version DESC`,
      { type: QueryTypes.SELECT },
    );
  }

  list(projectId: string, latestOnly = false, transaction?: Transaction) {
    return this.db.query<EngineeringDrawing>(
      `SELECT ${FIELDS} FROM engineering_drawings
      WHERE project_id=$projectId ORDER BY version DESC ${latestOnly ? 'LIMIT 1' : ''}`,
      {
        type: QueryTypes.SELECT,
        bind: { projectId },
        transaction,
      },
    );
  }

  async hasFile(
    projectId: string,
    driveId: string,
    driveVersion: string,
    transaction: Transaction,
  ) {
    const rows = await this.db.query<{ id: string }>(
      `SELECT id FROM engineering_drawings
      WHERE project_id=$projectId AND drive_id=$driveId AND drive_version=$driveVersion`,
      {
        type: QueryTypes.SELECT,
        bind: { projectId, driveId, driveVersion },
        transaction,
      },
    );
    return rows.length > 0;
  }

  async pdf(projectId: string, id: string) {
    const [file] = await this.db.query<{ content: Buffer }>(
      `SELECT content FROM engineering_drawings
      WHERE project_id=$projectId AND id=$id`,
      { type: QueryTypes.SELECT, bind: { projectId, id } },
    );
    return file?.content;
  }

  async insert(
    projectId: string,
    record: EngineeringDrawing,
    content: Buffer | null,
    transaction: Transaction,
  ) {
    await this.db.query(
      `INSERT INTO engineering_drawings (id, project_id,quotation_id,quotation_version,submitter_id,
      version,status,drive_id,drive_version,file_name,content,checklist,events,review)
      VALUES ($id,$projectId,$quotationId,$quotationVersion,$submitterId,$version,$status,$driveId,
      $driveVersion,$fileName,$content,$checklist::jsonb,$events::jsonb,$review::jsonb)`,
      {
        bind: {
          id: record.id,
          projectId,
          quotationId: record.quotationId,
          quotationVersion: record.quotationVersion,
          submitterId: record.submitterId,
          version: record.version,
          status: record.status,
          driveId: record.driveId,
          driveVersion: record.driveVersion,
          fileName: record.fileName,
          content,
          checklist: JSON.stringify(record.checklist),
          events: JSON.stringify(record.events),
          review: record.review ? JSON.stringify(record.review) : null,
        },
        transaction,
      },
    );
  }

  async advance(
    id: string,
    event: DrawingEvent,
    transaction: Transaction,
    patch: DrawingPatch = {},
  ) {
    const { sets, bind } = this.patchSql(patch);
    await this.db.query(
      `UPDATE engineering_drawings SET status=$status, events=events || $events::jsonb${sets} WHERE id=$id`,
      {
        transaction,
        bind: {
          ...bind,
          id,
          status: event.status,
          events: JSON.stringify([event]),
        },
      },
    );
  }

  /** Changes plan data without moving the status; an event may be appended to the plan history. */
  async patch(
    id: string,
    patch: DrawingPatch,
    event: DrawingEvent | null,
    transaction?: Transaction,
  ) {
    const { sets, bind } = this.patchSql(patch);
    await this.db.query(
      `UPDATE engineering_drawings SET events=events || $events::jsonb${sets} WHERE id=$id`,
      {
        transaction,
        bind: { ...bind, id, events: JSON.stringify(event ? [event] : []) },
      },
    );
  }

  /** Removes a plan that never left the office (nothing was sent to execution). */
  async remove(id: string, transaction: Transaction) {
    await this.db.query(`DELETE FROM engineering_drawings WHERE id=$id`, {
      transaction,
      bind: { id },
    });
  }

  private patchSql(patch: DrawingPatch) {
    const bind: Record<string, string | null> = {};
    let sets = '';
    for (const [key, column] of Object.entries(PATCH_COLUMNS)) {
      const value = patch[key as keyof DrawingPatch];
      if (value === undefined) continue;
      bind[`p_${key}`] = value === null ? null : JSON.stringify(value);
      sets += `, ${column}=$p_${key}::jsonb`;
    }
    return { sets, bind };
  }

  /** Turns a `planning` plan into a plan under review once its file exists. */
  async attachFile(
    id: string,
    file: {
      driveId: string;
      driveVersion: string;
      fileName: string;
      submitterId: string;
      review: PlanReview | null;
    },
    content: Buffer,
    event: DrawingEvent,
    transaction: Transaction,
  ) {
    await this.db.query(
      `UPDATE engineering_drawings SET status=$status, drive_id=$driveId, drive_version=$driveVersion,
      file_name=$fileName, submitter_id=$submitterId, content=$content, events=events || $events::jsonb,
      review=$review::jsonb
      WHERE id=$id AND status='planning'`,
      {
        transaction,
        bind: {
          ...file,
          review: file.review ? JSON.stringify(file.review) : null,
          id,
          content,
          status: event.status,
          events: JSON.stringify([event]),
        },
      },
    );
  }
}
