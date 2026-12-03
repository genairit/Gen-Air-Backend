import { Sequelize } from 'sequelize-typescript';
import { Injectable, Inject } from '@nestjs/common';
import { QueryTypes, Transaction } from 'sequelize';
import { ProviderNames } from '@Providers/database/provider-names';
import type { ICommercialCostingEvidence } from './commercial-pricing/commercial-costing-workbook';

export interface IArchitectAnalysisJob {
  actorId: string;
  attempt: number;
  projectId: string;
  fileIds: string[];
  generation: number;
  quotationId: string;
  quoteVersion: number | null;
}
export interface IArchitectAnalysisStatus {
  state: string;
  questions: string[];
  quotationId: string;
  commercialCosting?: boolean;
  commercialLinks?: { name: string; quotationId: string }[];
  commercialSheets?: { expected: number; received: number };
}

const MAX_ATTEMPTS = 3;

@Injectable()
export class ArchitectAnalysisRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly db: Sequelize,
  ) {}

  async queueNewFiles(
    projectId: string,
    actorId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      `UPDATE building_architect_quotations
       SET analysis_state='queued',analysis_actor_id=$actorId,analysis_attempt=0,
         analysis_generation=analysis_generation+1,analysis_run_at=now() + interval '2 seconds'
       WHERE project_id=$projectId AND cardinality(source_file_ids)>0`,
      { bind: { projectId, actorId }, transaction },
    );
  }

  async replaceSources(
    projectId: string,
    fileIds: string[],
    transaction: Transaction,
  ): Promise<boolean> {
    const [updated] = await this.db.query(
      `UPDATE building_architect_quotations SET source_file_ids=$fileIds::text[]
       WHERE project_id=$projectId AND NOT source_file_ids <@ $fileIds::text[]
       RETURNING project_id`,
      { bind: { projectId, fileIds }, transaction, type: QueryTypes.SELECT },
    );
    return Boolean(updated);
  }

  async missingCommercialSources(
    projectId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      `UPDATE building_architect_quotations SET analysis_generation=analysis_generation+1,
          analysis_state='needs_information', analysis_run_at=NULL, source_file_ids='{}',
          analysis_questions='["לא נשארו תוכניות בתיקיית האדריכל. העלו את קובצי המקור מחדש."]'::jsonb,
          analysis_evidence='[]'::jsonb
        WHERE project_id=$projectId`,
      { bind: { projectId }, transaction },
    );
  }

  async retry(
    projectId: string,
    actorId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      `UPDATE building_architect_quotations
       SET analysis_state='queued',analysis_actor_id=$actorId,analysis_attempt=0,
         analysis_generation=analysis_generation+1,analysis_run_at=now()
       WHERE project_id=$projectId AND cardinality(source_file_ids)>0
         AND analysis_state IN ('idle','failed','needs_information')`,
      { bind: { projectId, actorId }, transaction },
    );
  }

  async status(
    projectId: string,
    transaction?: Transaction,
  ): Promise<IArchitectAnalysisStatus | null> {
    const [row] = await this.db.query<IArchitectAnalysisStatus>(
      `SELECT analysis_state AS state, analysis_questions AS questions, quotation_id AS "quotationId",
              COALESCE(analysis_evidence->0->>'kind' = 'commercial' AND analysis_state IN ('ready','needs_information'),false) AS "commercialCosting",
              CASE WHEN analysis_evidence->0->>'kind'='commercial' THEN jsonb_build_object(
                'expected', jsonb_array_length(analysis_evidence->0->'takeoff'->'expectedSheets'),
                'received', jsonb_array_length(analysis_evidence->0->'takeoff'->'receivedSheets')
              ) END AS "commercialSheets",
              CASE WHEN analysis_state='ready' AND analysis_evidence->0->>'kind'='commercial'
                THEN analysis_evidence->0->'links' END AS "commercialLinks"
       FROM building_architect_quotations WHERE project_id=$projectId`,
      { bind: { projectId }, transaction, type: QueryTypes.SELECT },
    );
    return row ?? null;
  }

  async commercialCosting(
    projectId: string,
  ): Promise<ICommercialCostingEvidence | null> {
    const [row] = await this.db.query<{ evidence: ICommercialCostingEvidence }>(
      `SELECT analysis_evidence->0 AS evidence FROM building_architect_quotations
       WHERE project_id=$projectId AND analysis_evidence->0->>'kind'='commercial'
         AND analysis_state IN ('ready','needs_information')`,
      { bind: { projectId }, type: QueryTypes.SELECT },
    );
    return row?.evidence ?? null;
  }

  async claim(): Promise<IArchitectAnalysisJob | null> {
    const [job] = await this.db.query<IArchitectAnalysisJob>(
      `WITH expired AS (
         SELECT project_id FROM building_architect_quotations
         WHERE analysis_state='running' AND analysis_run_at<=now() AND analysis_attempt>=$maxAttempts
         FOR UPDATE SKIP LOCKED
       ), failed AS (
         UPDATE building_architect_quotations a
         SET analysis_state='failed',analysis_run_at=NULL,
           analysis_questions='["קריאת התוכניות נכשלה. ניתן לנסות שוב."]'::jsonb
         FROM expired WHERE a.project_id=expired.project_id
       ), next AS (
         SELECT project_id FROM building_architect_quotations
         WHERE analysis_state IN ('queued','running') AND analysis_run_at<=now()
           AND analysis_attempt<$maxAttempts
         ORDER BY analysis_run_at LIMIT 1 FOR UPDATE SKIP LOCKED
       )
       UPDATE building_architect_quotations a
       SET analysis_state='running',analysis_attempt=a.analysis_attempt+1,
         analysis_run_at=now() + interval '8 minutes'
       FROM next WHERE a.project_id=next.project_id
       RETURNING a.project_id AS "projectId", a.quotation_id AS "quotationId",
         a.analysis_actor_id AS "actorId",a.source_file_ids AS "fileIds",
         a.analysis_generation AS generation,a.analysis_attempt AS attempt,
         a.generated_quote_version AS "quoteVersion"`,
      { bind: { maxAttempts: MAX_ATTEMPTS }, type: QueryTypes.SELECT },
    );
    return job ?? null;
  }

  async owns(
    job: IArchitectAnalysisJob,
    transaction: Transaction,
  ): Promise<boolean> {
    const [claimed] = await this.db.query(
      `SELECT project_id FROM building_architect_quotations
       WHERE project_id=$projectId AND analysis_generation=$generation
         AND analysis_attempt=$attempt AND analysis_state='running' FOR UPDATE`,
      { bind: { ...job }, transaction, type: QueryTypes.SELECT },
    );
    return Boolean(claimed);
  }

  async complete(
    job: IArchitectAnalysisJob,
    result: {
      state: string;
      questions: string[];
      evidence: unknown[];
      quoteVersion: number | null;
    },
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      `UPDATE building_architect_quotations SET analysis_state=$state,analysis_run_at=NULL,
         analysis_questions=$questions::jsonb,analysis_evidence=$evidence::jsonb,
         generated_quote_version=$quoteVersion
       WHERE project_id=$projectId AND analysis_generation=$generation AND analysis_attempt=$attempt`,
      {
        bind: {
          ...job,
          ...result,
          evidence: JSON.stringify(result.evidence),
          questions: JSON.stringify(result.questions),
        },
        transaction,
      },
    );
  }

  async fail(job: IArchitectAnalysisJob): Promise<void> {
    const state = job.attempt >= MAX_ATTEMPTS ? 'failed' : 'queued';
    await this.db.query(
      `UPDATE building_architect_quotations SET analysis_state=$state,
         analysis_run_at=CASE WHEN $state='queued' THEN now()+interval '30 seconds' END,
         analysis_questions='["קריאת התוכניות נכשלה. ניתן לנסות שוב."]'::jsonb
       WHERE project_id=$projectId AND analysis_generation=$generation AND analysis_attempt=$attempt`,
      { bind: { ...job, state } },
    );
  }
}
