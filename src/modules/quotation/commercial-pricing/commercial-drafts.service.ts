import { Injectable } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import { QuotationService } from '../quotation.service';
import { UserService } from '@Modules/user/user.service';
import { QuotationRepository } from '../quotation.repository';
import { ProjectService } from '@Modules/project/project.service';
import type { ICommercialPricedOption } from './commercial-pricing';
import { CommercialIntakeRepository } from './commercial-intake.repository';
import type { IArchitectAnalysisJob } from '../architect-analysis.repository';
import { toAuthorizedUser } from '@Modules/auth/utilities/authorized-user.utility';
import { isAutomaticQuotationProject } from '../constants/architect-quotation.constant';

interface ICommercialDraftsResult {
  version: number | null;
  links: { name: string; quotationId: string }[];
}

const optionKey = (option: ICommercialPricedOption) =>
  option.name.trim().toUpperCase();

@Injectable()
export class CommercialDraftsService {
  constructor(
    private readonly intakes: CommercialIntakeRepository,
    private readonly projects: ProjectService,
    private readonly users: UserService,
    private readonly quotations: QuotationService,
    private readonly repository: QuotationRepository,
  ) {}

  async apply(
    job: IArchitectAnalysisJob,
    options: ICommercialPricedOption[],
    transaction: Transaction,
  ): Promise<ICommercialDraftsResult> {
    const snapshot = await this.projects.quotationSnapshot(
      job.projectId,
      transaction,
    );
    const isBuildingProject = snapshot.projectType?.canHaveApartments === true;
    const isManualProject = !isAutomaticQuotationProject(snapshot);

    if (isBuildingProject || isManualProject) {
      return { version: null, links: [] };
    }

    await this.intakes.register(
      job.projectId,
      snapshot.projectTypeId,
      transaction,
    );
    const intake = await this.intakes.get(job.projectId, transaction);
    const previous = new Map(Object.entries(intake?.alternativeQuotes ?? {}));
    const primaryKey = [...previous.entries()].find(
      ([, quote]) => quote.quotationId === job.quotationId,
    )?.[0];
    const primary =
      options.find((option) => optionKey(option) === primaryKey) ?? options[0];
    if (!primary) return { version: null, links: [] };

    const user = await this.users.findById(job.actorId, transaction);
    const { customerId } = await this.projects.quotationContext(
      job.projectId,
      transaction,
    );
    if (!user || !customerId || !intake)
      throw new Error('Project quotation context is unavailable');

    const actor = toAuthorizedUser(user, []);
    const result = new Map<string, { quotationId: string; version: number }>();
    const ordered = [
      primary,
      ...options.filter((option) => option !== primary),
    ];
    for (const option of ordered) {
      const key = optionKey(option);
      const isPrimary = option === primary;
      const current = {
        quotationId: job.quotationId,
        version: job.quoteVersion ?? 1,
      };
      const adoptsCurrentQuotation = !primaryKey && isPrimary;
      const existing =
        previous.get(key) ?? (adoptsCurrentQuotation ? current : null);
      const write = ({
        quotationId,
        version,
      }: {
        quotationId: string;
        version: number;
      }) =>
        this.quotations.applyArchitectAnalysis(
          {
            id: quotationId,
            projectId: job.projectId,
            actorId: job.actorId,
            expectedVersion: version,
            lines: option.quoteLines,
            buildingPrototype: false,
          },
          transaction,
        );
      let quotationId = existing?.quotationId;
      let version = existing ? await write(existing) : null;
      if (!quotationId || version === null) {
        quotationId = await this.quotations.createDraft(
          { projectId: job.projectId, customerId },
          actor,
          transaction,
          'architect-upload',
        );
        version = await write({ quotationId, version: 1 });
        if (version === null)
          throw new Error('New project quotation is unavailable');
      }
      result.set(key, { quotationId, version });
    }

    const activePrimary = result.get(optionKey(primary))!;
    if (activePrimary.quotationId !== job.quotationId) {
      await this.repository.replaceArchitectDraft(
        job.projectId,
        activePrimary.quotationId,
        transaction,
      );
    }
    await this.intakes.storeAlternatives(
      job.projectId,
      Object.fromEntries([...previous, ...result]),
      transaction,
    );
    const links = ordered.map((option) => ({
      name: option.name,
      quotationId: result.get(optionKey(option))!.quotationId,
    }));
    return { version: activePrimary.version, links };
  }
}
