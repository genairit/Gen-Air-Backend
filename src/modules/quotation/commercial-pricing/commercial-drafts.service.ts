import { Injectable } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import { QuotationService } from '../quotation.service';
import { UserService } from '@Modules/user/user.service';
import { ProjectService } from '@Modules/project/project.service';
import type { ICommercialPricedOption } from './commercial-pricing';
import { CommercialIntakeRepository } from './commercial-intake.repository';
import type { IArchitectAnalysisJob } from '../architect-analysis.repository';
import { toAuthorizedUser } from '@Modules/auth/utilities/authorized-user.utility';

@Injectable()
export class CommercialDraftsService {
  constructor(
    private readonly intakes: CommercialIntakeRepository,
    private readonly projects: ProjectService,
    private readonly users: UserService,
    private readonly quotations: QuotationService,
  ) {}

  async apply(
    job: IArchitectAnalysisJob,
    options: ICommercialPricedOption[],
    transaction: Transaction,
  ) {
    const intake = await this.intakes.get(job.projectId, transaction);
    const previous = new Map(Object.entries(intake?.alternativeQuotes ?? {}));
    const primaryKey = [...previous.entries()].find(
      ([, quote]) => quote.quotationId === job.quotationId,
    )?.[0];
    const keyFor = (option: ICommercialPricedOption) =>
      option.name.trim().toUpperCase();
    const primary = primaryKey
      ? options.find((option) => keyFor(option) === primaryKey)
      : options[0];
    if (!primary)
      return {
        version: null,
        links: [],
        questions: ['החלופה הראשית השתנתה ויש לעדכן את שיוך ההצעות'],
      };

    const version = await this.quotations.applyArchitectAnalysis(
      {
        id: job.quotationId,
        projectId: job.projectId,
        actorId: job.actorId,
        expectedVersion: job.quoteVersion ?? 1,
        lines: primary.quoteLines,
        buildingPrototype: false,
      },
      transaction,
    );
    if (version === null) return { version, links: [], questions: [] };

    previous.set(keyFor(primary), { quotationId: job.quotationId, version });
    const links = [{ name: primary.name, quotationId: job.quotationId }];
    const questions: string[] = [];
    if (options.length > 1) {
      const user = await this.users.findById(job.actorId, transaction);
      const { customerId } = await this.projects.quotationContext(
        job.projectId,
        transaction,
      );
      if (!user || !customerId || !intake)
        throw new Error('Commercial quotation context is unavailable');
      const actor = toAuthorizedUser(user, []);
      for (const option of options.filter((row) => row !== primary)) {
        const key = keyFor(option);
        const existing = previous.get(key);
        const quotationId =
          existing?.quotationId ??
          (await this.quotations.createDraft(
            { projectId: job.projectId, customerId },
            actor,
            transaction,
            'architect-upload',
          ));
        const optionVersion = await this.quotations.applyArchitectAnalysis(
          {
            id: quotationId,
            projectId: job.projectId,
            actorId: job.actorId,
            expectedVersion: existing?.version ?? 1,
            lines: option.quoteLines,
            buildingPrototype: false,
          },
          transaction,
        );
        if (optionVersion !== null) {
          previous.set(key, { quotationId, version: optionVersion });
          links.push({ name: option.name, quotationId });
        } else {
          questions.push(
            `לא ניתן לעדכן אוטומטית את ההצעה עבור החלופה ${option.name}`,
          );
        }
      }
    }
    await this.intakes.storeAlternatives(
      job.projectId,
      Object.fromEntries(previous),
      transaction,
    );
    return { version, links, questions };
  }
}
