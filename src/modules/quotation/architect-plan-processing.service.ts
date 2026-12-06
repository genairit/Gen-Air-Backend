import {
  priceCommercialTakeoff,
  commercialCatalogueReferences,
} from './commercial-pricing/commercial-pricing';

import {
  architectQuotationLock,
  isAutomaticQuotationProject,
} from './constants/architect-quotation.constant';

import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { QuotationService } from './quotation.service';
import { ProjectService } from '@Modules/project/project.service';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ArchitectPlanReader } from './architect-plan-reader.service';
import type { IArchitectAnalysisJob } from './architect-analysis.repository';
import { ArchitectEstimateWriter } from './architect-estimate-writer.service';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import { ArchitectPlanPricingService } from './architect-plan-pricing.service';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import { ARCHITECT_PLAN_READ_MODE } from './constants/architect-plan-reader.constant';
import { CommercialDraftsService } from './commercial-pricing/commercial-drafts.service';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { CommercialIntakeRepository } from './commercial-pricing/commercial-intake.repository';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const MAX_SOURCE_FILES = 24;
const POLL_MS = 5000;
const PROCESS_TIMEOUT_MS = 180_000;

@Injectable()
export class ArchitectPlanProcessingService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ArchitectPlanProcessingService.name);
  private timer?: ReturnType<typeof setInterval>;
  private active = false;

  constructor(
    private readonly repository: ArchitectAnalysisRepository,
    private readonly transactions: DatabaseTransactionService,
    private readonly drive: ProjectDriveService,
    private readonly reader: ArchitectPlanReader,
    private readonly pricing: ArchitectPlanPricingService,
    private readonly quotations: QuotationService,
    private readonly projects: ProjectService,
    private readonly commercialDrafts: CommercialDraftsService,
    private readonly commercialIntakes: CommercialIntakeRepository,
    private readonly estimates: ArchitectEstimateWriter,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.processNext(), POLL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async processNext(): Promise<void> {
    if (this.active) return;
    this.active = true;
    let job: IArchitectAnalysisJob | null = null;
    try {
      job = await this.repository.claim();
      if (job) await this.process(job);
    } catch (error) {
      this.logger.error(
        `Architect quotation processing failed${job ? ` for project ${job.projectId}` : ''} (${error instanceof Error ? error.name : 'unknown'})`,
      );
      if (job) {
        try {
          await this.repository.fail(job);
        } catch {
          this.logger.error(
            'Could not record architect analysis failure; the job lease will expire',
          );
        }
      }
    } finally {
      this.active = false;
    }
  }

  private async process(job: IArchitectAnalysisJob): Promise<void> {
    const project = await this.projects.quotationSnapshot(job.projectId);
    if (!isAutomaticQuotationProject(project)) {
      await this.transactions.run(async (transaction) => {
        if (!(await this.repository.owns(job, transaction))) return;
        await this.repository.complete(
          job,
          {
            state: 'edited',
            questions: [],
            evidence: [],
            quoteVersion: job.quoteVersion,
          },
          transaction,
        );
      });
      return;
    }
    const available = await this.drive.listProjectFiles(job.projectId);
    const byId = new Map(available.map((file) => [file.id, file]));
    const signal = AbortSignal.timeout(PROCESS_TIMEOUT_MS);
    const files: {
      id: string;
      name: string;
      mimeType: string;
      content: Buffer;
    }[] = [];
    const questions: string[] = [];
    let totalBytes = 0;
    const hashes = new Set<string>();
    for (const id of [...job.fileIds].sort()) {
      const file = byId.get(id);
      if (!file) {
        questions.push('אחד מקובצי המקור אינו זמין בתיקיית התיק');
        continue;
      }
      if (files.length >= MAX_SOURCE_FILES || totalBytes >= MAX_TOTAL_BYTES) {
        questions.push(
          'חלק מקובצי האדריכל חורגים ממגבלת הקריאה. יש לצמצם את חומר המקור.',
        );
        break;
      }
      const limit = Math.min(MAX_FILE_BYTES, MAX_TOTAL_BYTES - totalBytes);
      if (file.size && Number(file.size) > limit) {
        questions.push(`הקובץ ${file.name} חורג ממגבלת הקריאה`);
        continue;
      }
      const content = await this.drive.downloadProjectFile({
        signal,
        projectId: job.projectId,
        fileId: id,
        maxBytes: limit,
      });
      const hash = createHash('sha256').update(content).digest('hex');
      if (hashes.has(hash)) continue;
      hashes.add(hash);
      totalBytes += content.length;
      files.push({ id, name: file.name, mimeType: file.mimeType, content });
    }

    const buildingPrototype = project.projectType?.canHaveApartments === true;
    const mode = buildingPrototype
      ? ARCHITECT_PLAN_READ_MODE.BUILDING
      : ARCHITECT_PLAN_READ_MODE.COMMERCIAL;
    const analysis = files.length
      ? await this.reader.read(files, mode)
      : { areas: [], questions: [] };
    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        architectQuotationLock(job.projectId),
        transaction,
      );
      if (!(await this.repository.owns(job, transaction))) return;
      const takeoff = analysis.commercial;
      if (takeoff) {
        const intake = await this.commercialIntakes.get(
          job.projectId,
          transaction,
        );
        if (intake?.expectedSheets.length)
          takeoff.expectedSheets = intake.expectedSheets;
      }
      const pricing = takeoff
        ? priceCommercialTakeoff(
            takeoff,
            await this.pricing.catalogueForReferences(
              commercialCatalogueReferences(takeoff),
              transaction,
            ),
          )
        : null;
      const hasFiles = files.length > 0;
      const isMissingCommercialTakeoff =
        hasFiles && !takeoff && !buildingPrototype;
      const buildingPricing =
        buildingPrototype && hasFiles
          ? await this.pricing.price(analysis, transaction)
          : null;
      const allQuestions = [
        ...new Set([
          ...questions,
          ...analysis.questions,
          ...(pricing?.questions ?? []),
          ...(buildingPricing?.questions ?? []),
          ...(isMissingCommercialTakeoff
            ? ['לא נמצאו נתוני מדידה מתאימים לסוג התיק']
            : []),
        ]),
      ];
      const hasBuildingLines = (buildingPricing?.lines.length ?? 0) > 0;
      const hasCommercialLines =
        pricing?.options.some((option) => option.quoteLines.length > 0) ??
        false;
      const hasQuoteLines = hasBuildingLines || hasCommercialLines;
      if (!hasQuoteLines && !allQuestions.length) {
        allQuestions.push(
          'בתוכניות לא נמצאו כמויות ופריטים מזוהים שניתן לתמחר',
        );
      }
      const commercialResult =
        pricing && !allQuestions.length
          ? await this.commercialDrafts.apply(job, pricing.options, transaction)
          : null;
      const version = commercialResult
        ? commercialResult.version
        : await this.quotations.applyArchitectAnalysis(
            {
              id: job.quotationId,
              projectId: job.projectId,
              actorId: job.actorId,
              expectedVersion: job.quoteVersion ?? 1,
              lines: buildingPricing?.lines ?? [],
              buildingPrototype,
            },
            transaction,
          );
      if (version !== null) {
        const options = pricing?.options ?? [];
        const drafts = commercialResult?.links.length
          ? commercialResult.links.map((link) => ({
              id: link.quotationId,
              name: link.name,
              lines:
                options.find((option) => option.name === link.name)
                  ?.quoteLines ?? [],
            }))
          : [
              {
                id: job.quotationId,
                name: '',
                lines: buildingPricing?.lines ?? options[0]?.quoteLines ?? [],
              },
            ];
        for (const draft of drafts) {
          await this.estimates.save(job, draft, allQuestions, transaction);
        }
      }
      await this.repository.complete(
        job,
        {
          state:
            version === null
              ? 'edited'
              : allQuestions.length
                ? 'needs_information'
                : 'ready',
          questions: allQuestions.slice(0, 50),
          evidence:
            takeoff && pricing
              ? [
                  {
                    kind: 'commercial',
                    questions: allQuestions.slice(0, 50),
                    takeoff,
                    options: pricing.options,
                    links: commercialResult?.links ?? [],
                  },
                ]
              : [],
          quoteVersion: version ?? job.quoteVersion,
        },
        transaction,
      );
    });
  }
}
