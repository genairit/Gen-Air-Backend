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
