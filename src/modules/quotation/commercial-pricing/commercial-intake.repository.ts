import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { QueryTypes, type Transaction } from 'sequelize';
import { ProviderNames } from '@Providers/database/provider-names';
import type { IExpectedCommercialSheet } from './commercial-takeoff.interface';

export interface ICommercialIntake {
  projectId: string;
  sourceFingerprint: string | null;
  alternativeQuotes: Record<string, { quotationId: string; version: number }>;
  expectedSheets: IExpectedCommercialSheet[];
}

@Injectable()
export class CommercialIntakeRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly db: Sequelize,
  ) {}

  async register(
    projectId: string,
    projectTypeId: string,
    transaction?: Transaction,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO commercial_architect_intakes(project_id)
       SELECT id FROM projects WHERE id=$projectId AND project_type_id=$projectTypeId
         AND parent_project_id IS NULL AND deleted_at IS NULL
       ON CONFLICT (project_id) DO NOTHING`,
      { bind: { projectId, projectTypeId }, transaction },
    );
  }

  async claim(projectTypeId: string): Promise<ICommercialIntake | null> {
    const [row] = await this.db.query<ICommercialIntake>(
      `WITH due AS (
         SELECT i.project_id FROM commercial_architect_intakes i
         JOIN projects p ON p.id=i.project_id
         WHERE p.project_type_id=$projectTypeId AND p.deleted_at IS NULL
           AND p.drive_folder_id IS NOT NULL AND i.next_scan_at<=now()
         ORDER BY i.next_scan_at, i.project_id LIMIT 1 FOR UPDATE OF i SKIP LOCKED
       )
       UPDATE commercial_architect_intakes i SET next_scan_at=now()+interval '2 minutes'
       FROM due WHERE due.project_id=i.project_id
       RETURNING i.project_id AS "projectId", i.source_fingerprint AS "sourceFingerprint",
         i.expected_sheets AS "expectedSheets", i.alternative_quotes AS "alternativeQuotes"`,
      { bind: { projectTypeId }, type: QueryTypes.SELECT },
    );
    return row ?? null;
  }

  async get(
    projectId: string,
    transaction?: Transaction,
  ): Promise<ICommercialIntake | null> {
    const [row] = await this.db.query<ICommercialIntake>(
      `SELECT project_id AS "projectId", source_fingerprint AS "sourceFingerprint",
              expected_sheets AS "expectedSheets", alternative_quotes AS "alternativeQuotes"
       FROM commercial_architect_intakes WHERE project_id=$projectId`,
      { bind: { projectId }, transaction, type: QueryTypes.SELECT },
    );
    return row ?? null;
  }

  async invalidateSourceScan(
    projectId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      "UPDATE commercial_architect_intakes SET source_fingerprint='upload:'||gen_random_uuid()::text WHERE project_id=$projectId",
      { bind: { projectId }, transaction },
    );
  }

  async rememberSources(
    projectId: string,
    fingerprint: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      'UPDATE commercial_architect_intakes SET source_fingerprint=$fingerprint WHERE project_id=$projectId',
      { bind: { projectId, fingerprint }, transaction },
    );
  }

  async setExpectedSheets(
    projectId: string,
    expectedSheets: IExpectedCommercialSheet[],
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      'UPDATE commercial_architect_intakes SET expected_sheets=$sheets::jsonb WHERE project_id=$projectId',
      {
        bind: { projectId, sheets: JSON.stringify(expectedSheets) },
        transaction,
      },
    );
  }

  async storeAlternatives(
    projectId: string,
    alternatives: ICommercialIntake['alternativeQuotes'],
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      'UPDATE commercial_architect_intakes SET alternative_quotes=$alternatives::jsonb WHERE project_id=$projectId',
      {
        bind: { projectId, alternatives: JSON.stringify(alternatives) },
        transaction,
      },
    );
  }
}
