import type {
  IEstimateArea,
  IEstimateLine,
} from '@Modules/engineering-estimate/interfaces/engineering-estimate.interface';

import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import type { IArchitectAnalysisJob } from './architect-analysis.repository';
import { estimateSubtotal } from '@Modules/engineering-estimate/estimate-pricing.service';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { EngineeringEstimateRepository } from '@Modules/engineering-estimate/engineering-estimate.repository';

@Injectable()
export class ArchitectEstimateWriter {
  constructor(
    private readonly estimates: EngineeringEstimateRepository,
    private readonly transactions: DatabaseTransactionService,
  ) {}

  async save(
    job: IArchitectAnalysisJob,
    draft: { id: string; name: string; lines: IEstimateLine[] },
    questions: string[],
    transaction: Transaction,
  ): Promise<string> {
    // Keep reviewed or edited estimates intact when updated plans are processed.
    await this.transactions.lockKey(
      `engineering-estimate:${draft.id}`,
      transaction,
    );
    let id = draft.id;
    let existing = await this.estimates.find(draft.id, transaction);
    if (
      existing &&
      (existing.projectId !== job.projectId ||
        existing.architectDraft?.version !== existing.version ||
        !existing.architectDraft.quotationOnApproval ||
        existing.createdById !== job.actorId ||
        (await this.estimates.revision(
          draft.id,
          existing.version,
          transaction,
        )))
    ) {
      id = randomUUID();
      existing = null;
    }
    const areas = new Map<string, IEstimateArea>();
    const lines = draft.lines.map((line) => {
      const area = areas.get(line.areaId) ?? {
        id: randomUUID(),
        name: line.areaName.slice(0, 250),
        repeatCount: 1,
        lines: [],
      };
      areas.set(line.areaId, area);
      if (line.catalogueItemId)
        area.lines.push({
          id: randomUUID(),
          quantity: line.quantity,
          catalogueItemId: line.catalogueItemId,
          source: (line.provenance ?? line.description).slice(0, 500),
        });
      return { ...line, areaId: area.id };
    });
    const version = (existing?.version ?? 0) + 1;
    const record = {
      id,
      projectId: job.projectId,
      createdById: existing?.createdById ?? job.actorId,
      version,
      updatedAt: new Date(),
      name: ['כתב כמויות מהתוכניות', draft.name]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 250),
      scope: 'hvac' as const,
      setupStep: 'complete' as const,
      preparationStep: 1,
      areas: [...areas.values()],
      questions: questions.slice(0, 50).map((prompt) => ({
        id: randomUUID(),
        prompt: prompt.slice(0, 250),
        options: ['נבדק ותוקן', 'לא רלוונטי'],
        answer: null,
      })),
      architectDraft: {
        version,
        quotationId: null,
        quotationOnApproval: true,
        pricing: { lines, subtotal: estimateSubtotal(lines) },
      },
    };
    if (existing) await this.estimates.update(record, transaction);
    else await this.estimates.insert(record, transaction);
    return id;
  }
}
