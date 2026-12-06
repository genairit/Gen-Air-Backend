import { Sequelize } from 'sequelize-typescript';
import { Injectable, Inject } from '@nestjs/common';
import { QueryTypes, Transaction } from 'sequelize';
import { ProviderNames } from '@Providers/database/provider-names';
import type { ICommercialCostingEvidence } from './commercial-pricing/commercial-costing-workbook';

type TEstimateOptions = Record<string, string>;
interface IAnalysisViewer {
  id: string;
  canReview: boolean;
  canReadQuote: boolean;
  canReadEstimate: boolean;
}
export interface ICommercialAnalysisLink {
  name: string;
  estimateId: string | null;
  quotationId: string | null;
}
export interface IArchitectAnalysisJob {
  actorId: string;
  attempt: number;
  projectId: string;
  fileIds: string[];
  generation: number;
  estimateId: string;
  optionEstimateIds: TEstimateOptions;
}
export interface IArchitectAnalysisStatus {
  state: string;
  questions: string[];
  quotationId: string | null;
  estimateId?: string | null;
  commercialCosting?: boolean;
  commercialLinks?: ICommercialAnalysisLink[];
  commercialSheets?: { expected: number; received: number };
}

const MAX_ATTEMPTS = 3;

const legacyReviewEvidence = `CASE WHEN a.estimate_id IS NULL AND a.quotation_id IS NOT NULL THEN
  a.analysis_evidence || jsonb_build_array(jsonb_build_object('kind','legacy-review','state',a.analysis_state,
    'links',COALESCE(a.analysis_evidence->0->'links','[]'::jsonb))) ELSE a.analysis_evidence END`;

@Injectable()
export class ArchitectAnalysisRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly db: Sequelize,
  ) {}

  async selectSources(
    projectId: string,
    fileIds: string[],
    transaction: Transaction,
  ): Promise<boolean> {
    const [updated] = await this.db.query(
      `INSERT INTO building_architect_quotations AS a (project_id,estimate_id,source_file_ids)
       VALUES ($projectId, gen_random_uuid(), $fileIds::text[])
       ON CONFLICT (project_id) DO UPDATE SET source_file_ids=EXCLUDED.source_file_ids,
         analysis_evidence=${legacyReviewEvidence},
         estimate_id=COALESCE(a.estimate_id, EXCLUDED.estimate_id)
       WHERE a.estimate_id IS NULL OR NOT
         (a.source_file_ids @> EXCLUDED.source_file_ids
          AND a.source_file_ids <@ EXCLUDED.source_file_ids)
       RETURNING project_id`,
      { bind: { projectId, fileIds }, transaction, type: QueryTypes.SELECT },
    );
    return Boolean(updated);
  }

  async queueNewFiles(
    projectId: string,
    actorId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      `UPDATE building_architect_quotations a
       SET analysis_evidence=${legacyReviewEvidence},analysis_state='estimate_queued',estimate_id=COALESCE(estimate_id,gen_random_uuid()),analysis_actor_id=$actorId,analysis_attempt=0,
         analysis_generation=analysis_generation+1,analysis_run_at=now() + interval '2 seconds'
       WHERE project_id=$projectId AND cardinality(source_file_ids)>0`,
      { bind: { projectId, actorId }, transaction },
    );
  }

  async retry(
    projectId: string,
    actorId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      `UPDATE building_architect_quotations a
       SET analysis_evidence=${legacyReviewEvidence},analysis_state='estimate_queued',estimate_id=COALESCE(estimate_id,gen_random_uuid()),analysis_actor_id=$actorId,analysis_attempt=0,
         analysis_generation=analysis_generation+1,analysis_run_at=now()
       WHERE project_id=$projectId AND cardinality(source_file_ids)>0
         AND analysis_state IN ('idle','failed','needs_information')`,
      { bind: { projectId, actorId }, transaction },
    );
  }

  async status(
    projectId: string,
    transaction?: Transaction,
    viewer?: IAnalysisViewer,
  ): Promise<IArchitectAnalysisStatus | null> {
    const [row] = await this.db.query<IArchitectAnalysisStatus>(
      `SELECT CASE a.analysis_state WHEN 'estimate_queued' THEN 'queued' WHEN 'estimate_running' THEN 'running' ELSE a.analysis_state END AS state,
              analysis_questions AS questions,
              CASE WHEN $canReadQuote THEN CASE WHEN a.estimate_id IS NULL THEN a.quotation_id ELSE approved.quotation_id END END AS "quotationId",
              CASE WHEN $canReadEstimate AND ($canReview OR e.created_by_id=$actorId::uuid) THEN e.id END AS "estimateId",
              COALESCE(analysis_evidence->0->>'kind' = 'commercial' AND analysis_state IN ('ready','needs_information'),false) AS "commercialCosting",
              CASE WHEN analysis_evidence->0->>'kind'='commercial' THEN jsonb_build_object(
                'expected', jsonb_array_length(analysis_evidence->0->'takeoff'->'expectedSheets'),
                'received', jsonb_array_length(analysis_evidence->0->'takeoff'->'receivedSheets')
              ) END AS "commercialSheets",
              CASE WHEN a.estimate_id IS NULL AND $canReadQuote AND analysis_state='ready'
                   THEN analysis_evidence->0->'links'
                   WHEN a.estimate_id IS NOT NULL AND analysis_state IN ('ready','needs_information') THEN (
                SELECT jsonb_agg(jsonb_build_object('name', opt.key, 'estimateId', CASE WHEN $canReadEstimate AND ($canReview OR alt.created_by_id=$actorId::uuid) THEN alt.id END,
                  'quotationId', CASE WHEN $canReadQuote THEN aq.quotation_id END) ORDER BY opt.key)
                FROM jsonb_each_text(a.option_estimate_ids) opt
                JOIN engineering_estimates alt ON alt.id=opt.value::uuid AND alt.project_id=a.project_id
                LEFT JOIN LATERAL (SELECT r.quotation_id FROM engineering_estimate_revisions r
                  JOIN quotations q ON q.id=r.quotation_id AND q.deleted_at IS NULL
                  WHERE r.estimate_id=alt.id AND r.version=alt.version AND r.approved_at IS NOT NULL) aq ON true
                WHERE ($canReadEstimate AND ($canReview OR alt.created_by_id=$actorId::uuid)) OR ($canReadQuote AND aq.quotation_id IS NOT NULL)
              ) END AS "commercialLinks"
       FROM building_architect_quotations a
       LEFT JOIN engineering_estimates e ON e.id=COALESCE(a.estimate_id,a.quotation_id) AND e.project_id=a.project_id AND e.contents ? 'architectDraft'
       LEFT JOIN LATERAL (SELECT r.quotation_id FROM engineering_estimate_revisions r
         JOIN quotations q ON q.id=r.quotation_id AND q.deleted_at IS NULL
         WHERE r.estimate_id=e.id AND r.version=e.version AND r.approved_at IS NOT NULL) approved ON true
       WHERE a.project_id=$projectId`,
      {
        bind: {
          projectId,
          canReview: viewer?.canReview ?? false,
          canReadQuote: viewer?.canReadQuote ?? false,
          canReadEstimate: viewer?.canReadEstimate ?? false,
          actorId: viewer?.id ?? null,
        },
        transaction,
        type: QueryTypes.SELECT,
      },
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
         WHERE analysis_state IN ('running','estimate_running') AND analysis_run_at<=now() AND analysis_attempt>=$maxAttempts
         FOR UPDATE SKIP LOCKED
       ), failed AS (
         UPDATE building_architect_quotations a
         SET analysis_state='failed',analysis_run_at=NULL,
           analysis_questions='["קריאת התוכניות נכשלה. ניתן לנסות שוב."]'::jsonb
         FROM expired WHERE a.project_id=expired.project_id
       ), next AS (
         SELECT project_id FROM building_architect_quotations
         WHERE analysis_state IN ('queued','running','estimate_queued','estimate_running') AND analysis_run_at<=now()
           AND analysis_attempt<$maxAttempts
         ORDER BY analysis_run_at LIMIT 1 FOR UPDATE SKIP LOCKED
       )
       UPDATE building_architect_quotations a
       SET analysis_evidence=${legacyReviewEvidence},analysis_state='estimate_running',estimate_id=COALESCE(estimate_id,gen_random_uuid()),analysis_attempt=a.analysis_attempt+1,
         analysis_run_at=now() + interval '8 minutes'
       FROM next WHERE a.project_id=next.project_id
       RETURNING a.project_id AS "projectId", a.estimate_id AS "estimateId",
         a.analysis_actor_id AS "actorId",a.source_file_ids AS "fileIds",
         a.analysis_generation AS generation,a.analysis_attempt AS attempt,
         a.option_estimate_ids AS "optionEstimateIds"`,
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
         AND analysis_attempt=$attempt AND analysis_state='estimate_running' FOR UPDATE`,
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
      estimateId: string;
      optionEstimateIds: TEstimateOptions;
    },
    transaction: Transaction,
  ): Promise<void> {
    await this.db.query(
      `UPDATE building_architect_quotations SET analysis_state=$state,analysis_run_at=NULL,
         analysis_questions=$questions::jsonb,analysis_evidence=$evidence::jsonb || jsonb_path_query_array(analysis_evidence, '$[*] ? (@.kind == "legacy-review")'),
         estimate_id=$estimateId,option_estimate_ids=$optionEstimateIds::jsonb
       WHERE project_id=$projectId AND analysis_generation=$generation AND analysis_attempt=$attempt`,
      {
        bind: {
          ...job,
          ...result,
          evidence: JSON.stringify(result.evidence),
          optionEstimateIds: JSON.stringify(result.optionEstimateIds),
          questions: JSON.stringify(result.questions),
        },
        transaction,
      },
    );
  }

  async fail(job: IArchitectAnalysisJob): Promise<void> {
    const state = job.attempt >= MAX_ATTEMPTS ? 'failed' : 'estimate_queued';
    await this.db.query(
      `UPDATE building_architect_quotations SET analysis_state=$state,
         analysis_run_at=CASE WHEN $state='estimate_queued' THEN now()+interval '30 seconds' END,
         analysis_questions='["קריאת התוכניות נכשלה. ניתן לנסות שוב."]'::jsonb
       WHERE project_id=$projectId AND analysis_generation=$generation AND analysis_attempt=$attempt`,
      { bind: { ...job, state } },
    );
  }
}
