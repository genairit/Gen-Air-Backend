import {
  PROJECT_BOQ_LIMITS,
  PROJECT_BOQ_JENNY_TOOL,
  PROJECT_BOQ_JENNY_PROMPT,
  PROJECT_BOQ_JENNY_MESSAGES,
} from './constants';

import {
  Inject,
  Injectable,
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  expandSelection,
  mergeDraftLines,
  parseCatalogueSelections,
  describeCatalogueSources,
} from './utilities/project-boq-jenny.utility';

import type {
  IProjectBoqDraftLine,
  IProjectBoqJennyDraft,
  IProjectCatalogueUsage,
  IProjectCatalogueSource,
  IJennyCatalogueSelection,
} from './interfaces/project-boq-jenny.interface';

import Decimal from 'decimal.js';
import { Meta, TypedLogger } from '@Logger/logger.service';
import type { ILlmProvider } from '@Interfaces/llm.interface';
import { ProjectBoqRepository } from './project-boq.repository';
import { ProjectService } from '@Modules/project/project.service';
import { JENNY_LIMITS } from '@Modules/jenny/constants/jenny.constant';
import { QuotationService } from '@Modules/quotation/quotation.service';
import { LLM_MESSAGE_ROLES, LLM_PROVIDER } from '@Constants/llm.constant';
import type { IJennyBoundTool } from '@Modules/jenny/interfaces/jenny.interface';
import { QUOTATION_STATUS } from '@Modules/quotation/constants/quotation.constant';
import { runJennyToolLoop } from '@Modules/jenny/utilities/jenny-tool-loop.utility';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import { CatalogueMaterialService } from '@Modules/material/catalogue-material.service';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

@Injectable()
export class ProjectBoqJennyService {
  private readonly logger = new TypedLogger<Meta>(ProjectBoqJennyService.name);

  constructor(
    private readonly repository: ProjectBoqRepository,
    private readonly projects: ProjectService,
    private readonly quotations: QuotationService,
    private readonly catalogue: CatalogueItemService,
    private readonly breakdowns: CatalogueMaterialService,
    private readonly transactions: DatabaseTransactionService,
    @Inject(LLM_PROVIDER) private readonly llmProvider: ILlmProvider,
  ) {}

  async draft(projectId: string): Promise<IProjectBoqJennyDraft> {
    await this.projects.getById(projectId);
    if (!this.llmProvider.isConfigured()) {
      throw new ServiceUnavailableException(
        PROJECT_BOQ_JENNY_MESSAGES.NOT_CONFIGURED,
      );
    }

    const sources = await this.catalogueSources(projectId);
    if (sources.length === 0) {
      return {
        message: PROJECT_BOQ_JENNY_MESSAGES.NO_CATALOGUE,
        lines: [],
        unmappedCatalogueItems: [],
      };
    }

    const { message, selections } = await this.askJenny(sources);
    const usages = sources.flatMap((source) => source.items);
    return this.expand(selections, usages, message);
  }

  private async askJenny(
    sources: IProjectCatalogueSource[],
  ): Promise<{ message: string; selections: IJennyCatalogueSelection[] }> {
    const knownIds = new Set(
      sources.flatMap((source) =>
        source.items.map((item) => item.catalogueItemId),
      ),
    );
    const selections: IJennyCatalogueSelection[] = [];
    const addCatalogueItems: IJennyBoundTool = {
      definition: {
        name: PROJECT_BOQ_JENNY_TOOL.NAME,
        description: PROJECT_BOQ_JENNY_TOOL.DESCRIPTION,
        parameters: PROJECT_BOQ_JENNY_TOOL.PARAMETERS,
      },
      run: (args) => {
        const parsed = parseCatalogueSelections(args, knownIds);
        selections.push(...parsed.accepted);
        return Promise.resolve({
          data: { added: parsed.accepted.length, rejected: parsed.rejected },
          sources: [],
        });
      },
    };

    try {
      const outcome = await runJennyToolLoop({
        provider: this.llmProvider,
        tools: [addCatalogueItems],
        maxRounds: PROJECT_BOQ_LIMITS.MAX_JENNY_ROUNDS,
        signal: AbortSignal.timeout(JENNY_LIMITS.CHAT_DEADLINE_MS),
        messages: [
          { role: LLM_MESSAGE_ROLES.SYSTEM, content: PROJECT_BOQ_JENNY_PROMPT },
          {
            role: LLM_MESSAGE_ROLES.USER,
            content: describeCatalogueSources(sources),
          },
        ],
      });
      this.logger.info({
        rounds: outcome.rounds,
        selections: selections.length,
        promptUsage: outcome.usage.inputTokens,
        completionUsage: outcome.usage.outputTokens,
        message: 'Jenny drafted a purchase bill',
      });
      return { message: outcome.message, selections };
    } catch (error) {
      this.logger.error({
        error: error instanceof Error ? error.constructor.name : null,
        message: 'Jenny purchase bill draft failed',
      });
      throw new BadGatewayException(PROJECT_BOQ_JENNY_MESSAGES.FAILED);
    }
  }

  private async expand(
    selections: IJennyCatalogueSelection[],
    usages: IProjectCatalogueUsage[],
    jennyMessage: string,
  ): Promise<IProjectBoqJennyDraft> {
    const usageById = new Map(
      usages.map((usage) => [usage.catalogueItemId, usage]),
    );
    const expanded: IProjectBoqDraftLine[][] = [];
    const unmapped = new Set<string>();
    for (const selection of selections) {
      const usage = usageById.get(selection.catalogueItemId);
      const breakdown = await this.breakdowns.getCurrent(
        selection.catalogueItemId,
      );
      const lines = expandSelection({
        selection,
        breakdown,
        description: usage?.description ?? selection.catalogueItemId,
      });
      if (lines.length === 0) {
        unmapped.add(usage?.sku ?? selection.catalogueItemId);
      }

      expanded.push(lines);
    }

    const lines = mergeDraftLines(expanded.flat());
    return {
      lines,
      unmappedCatalogueItems: [...unmapped],
      message:
        lines.length === 0 ? PROJECT_BOQ_JENNY_MESSAGES.NO_LINES : jennyMessage,
    };
  }

  private async catalogueSources(
    projectId: string,
  ): Promise<IProjectCatalogueSource[]> {
    const [quotationSources, estimateSources] = await Promise.all([
      this.quotationSources(projectId),
      this.estimateSources(projectId),
    ]);
    return [...quotationSources, ...estimateSources]
      .filter((source) => source.items.length > 0)
      .map((source) => ({
        ...source,
        items: source.items.slice(
          0,
          PROJECT_BOQ_LIMITS.MAX_JENNY_CATALOGUE_ITEMS,
        ),
      }));
  }

  private async quotationSources(
    projectId: string,
  ): Promise<IProjectCatalogueSource[]> {
    const quotations = await this.repository.projectQuotations(projectId);
    const sources: IProjectCatalogueSource[] = [];
    for (const quotation of quotations) {
      const document = await this.quotations.document(quotation.id);
      const approved = document.status === QUOTATION_STATUS.APPROVED;
      sources.push({
        label: `הצעת מחיר ${document.number} גרסה ${document.version}${approved ? ' (מאושרת)' : ''}`,
        items: document.sections.flatMap((section) =>
          section.items.map((item) => ({
            catalogueItemId: item.catalogueItemId,
            sku: item.sku,
            description: item.description.trim() || item.sku,
            quantity: item.quantity,
            systemTitle: section.title.trim(),
          })),
        ),
      });
    }

    return sources;
  }

  private async estimateSources(
    projectId: string,
  ): Promise<IProjectCatalogueSource[]> {
    const estimates = await this.repository.projectEstimateAreas(projectId);
    const ids = estimates.flatMap((estimate) =>
      estimate.areas.flatMap((area) =>
        area.lines.map((line) => line.catalogueItemId),
      ),
    );
    const items = await this.transactions.readSnapshot((transaction) =>
      this.catalogue.getByIds([...new Set(ids)], transaction),
    );
    const itemById = new Map(items.map((item) => [item.id, item]));
    return estimates.map((estimate) => ({
      label: `כתב כמויות ${estimate.name}`,
      items: estimate.areas.flatMap((area) =>
        area.lines.flatMap((line) => {
          const item = itemById.get(line.catalogueItemId);
          if (!item) {
            return [];
          }

          return [
            {
              catalogueItemId: item.id,
              sku: item.sku,
              description: item.description,
              quantity: new Decimal(line.quantity)
                .times(area.repeatCount)
                .toString(),
              systemTitle: area.name.trim(),
            },
          ];
        }),
      ),
    }));
  }
}
