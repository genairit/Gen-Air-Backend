import type {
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
 quotation_version AS "quotationVersion", checklist, events`;
@Injectable()
export class EngineeringDrawingRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly db: Sequelize,
  ) {}

  listLatestPerProject(): Promise<DrawingListEntry[]> {
    return this.db.query<DrawingListEntry>(
      `SELECT DISTINCT ON (d.project_id) d.id, d.project_id AS "projectId",
        p.name AS "projectName", d.status, d.version,
        TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS "submitterName",
        (d.events -> -1 ->> 'at') AS "updatedAt"
      FROM engineering_drawings d
      JOIN projects p ON p.id = d.project_id AND p.deleted_at IS NULL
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
    content: Buffer,
    transaction: Transaction,
  ) {
    await this.db.query(
      `INSERT INTO engineering_drawings (id, project_id,quotation_id,quotation_version,submitter_id,
      version,status,drive_id,drive_version,file_name,content,checklist,events)
      VALUES ($id,$projectId,$quotationId,$quotationVersion,$submitterId,$version,$status,$driveId,
      $driveVersion,$fileName,$content,$checklist::jsonb,$events::jsonb)`,
      {
        bind: {
          ...record,
          projectId,
          content,
          checklist: JSON.stringify(record.checklist),
          events: JSON.stringify(record.events),
        },
        transaction,
      },
    );
  }

  async advance(id: string, event: DrawingEvent, transaction: Transaction) {
    await this.db.query(
      `UPDATE engineering_drawings SET status=$status, events=events || $events::jsonb WHERE id=$id`,
      {
        transaction,
        bind: { id, status: event.status, events: JSON.stringify([event]) },
      },
    );
  }
}
