import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import {
  estimateSubtotal,
  EstimatePricingService,
} from './estimate-pricing.service';

import type {
  EstimateSketchDto,
  EstimateQuotationDto,
} from './dto/engineering-estimate.dto';

import {
  ESTIMATE_STATUS,
  ESTIMATE_PLAN_MIME,
  ESTIMATE_DOCUMENT_KIND,
} from './constants/engineering-estimate.constant';

import type {
  IEstimateLine,
  IEstimateView,
  IEstimateRecord,
  IEstimateRevision,
  IEstimateReviewSnapshot,
} from './interfaces/engineering-estimate.interface';

import { Transaction } from 'sequelize';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectService } from '@Modules/project/project.service';
import { assertPermissions } from '@Utilities/permission.utility';
import { CustomerService } from '@Modules/customer/customer.service';
import { EstimateDocumentService } from './estimate-document.service';
import { ENGINEERING_QUANTITY_RULES_VERSION } from './quantity-rules';
import { QuotationService } from '@Modules/quotation/quotation.service';
import { EngineeringEstimateService } from './engineering-estimate.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { EngineeringEstimateRepository } from './engineering-estimate.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

interface IEstimateActor {
  id: string;
  actor: IAuthorizedUser;
}

interface IPairedSamples {
  areaIds: string[];
  images: {
    name: string;
    areaName: string;
    mimeType: string;
    base64: string;
  }[];
}

const requirePricedLines = (
  lines: IEstimateLine[],
  message = 'יש להוסיף שורות ולהשלים את כל המחירים לפני הפקת הסקיצה',
): void => {
  const hasMissingPrice = lines.some(
    ({ unitPrice, catalogueItemId, quantity }): boolean =>
      unitPrice === null ||
      !Number.isFinite(Number(unitPrice)) ||
      Number(unitPrice) < 0 ||
      catalogueItemId === null ||
      !Number.isFinite(Number(quantity)) ||
      Number(quantity) <= 0,
  );
  if (lines.length === 0 || hasMissingPrice) {
    throw new BadRequestException(message);
  }
};

@Injectable()
export class EstimateApprovalService {
  constructor(
    private readonly repository: EngineeringEstimateRepository,
    private readonly estimates: EngineeringEstimateService,
    private readonly transactions: DatabaseTransactionService,
    private readonly documents: EstimateDocumentService,
    private readonly pricing: EstimatePricingService,
    private readonly projects: ProjectService,
    private readonly customers: CustomerService,
    private readonly quotations: QuotationService,
  ) {}

  async sketch(
    request: IEstimateActor,
    input: EstimateSketchDto,
  ): Promise<Buffer> {
    const captured = await this.transactions.run(async (transaction) => {
      const record = await this.estimates.lockVersion(
        { ...request, version: input.version },
        transaction,
      );
      const prior = await this.repository.revision(
        record.id,
        record.version,
        transaction,
      );
      this.assertSameSamples(prior?.snapshot.samples ?? null, input.samples);
      const saved = await this.repository.getSketch(
        record.id,
        record.version,
        transaction,
      );
      if (saved) {
        return { saved, snapshot: null, images: [] };
      }

      if (record.preparationStep !== undefined && record.preparationStep < 5) {
        throw new ConflictException(
          'יש להשלים את אישור ההוצאה והכנת כתב הכמויות לפני הפקת סקיצה',
        );
      }

      if (
        record.questions.some((question): boolean => question.answer === null)
      ) {
        throw new BadRequestException(
          'יש להשלים את השאלות לבירור לפני הפקת הסקיצה',
        );
      }

      const { areaIds, images } = await this.pairedSamples(
        request.id,
        input,
        record.areas,
        transaction,
      );
      const lines =
        record.architectDraft?.pricing?.lines ??
        (await this.pricing.calculate(record.areas, record.scope, transaction));
      requirePricedLines(lines);

      if (
        areaIds.some(
          (id): boolean => !lines.some((line): boolean => line.areaId === id),
        )
      ) {
        throw new BadRequestException(
          'לכל אזור שנבחר לסקיצה חייבות להיות שורות מתומחרות',
        );
      }

      const project = record.projectId
        ? await this.projects.quotationSnapshot(record.projectId, transaction)
        : null;
      const customer = project?.customerId
        ? await this.customers.getById(project.customerId, transaction)
        : null;
      const plans = await this.repository.plans(record.id, transaction);
      const snapshot: IEstimateReviewSnapshot = {
        name: record.name,
        areaIds,
        samples: input.samples,
        projectId: record.projectId,
        projectName: project?.name ?? null,
        customerId: customer?.id ?? null,
        customerName: customer?.name ?? null,
        lines,
        subtotal: estimateSubtotal(lines),
        rulesVersion: ENGINEERING_QUANTITY_RULES_VERSION,
        planIds: plans.map((plan): string => plan.id),
        contents: {
          areas: record.areas,
          questions: record.questions,
          scope: record.scope,
          setupStep: record.setupStep,
        },
      };
      return { saved: null, snapshot, images };
    });

    if (captured.saved) {
      return captured.saved;
    }

    const snapshot = captured.snapshot;
    if (!snapshot) {
      throw new ConflictException('לא נמצאה גרסת סקיצה');
    }

    const lines = snapshot.lines.filter((line): boolean =>
      snapshot.areaIds.includes(line.areaId),
    );
    const pdf = await this.documents.render({
      kind: ESTIMATE_DOCUMENT_KIND.SKETCH,
      version: input.version,
      snapshot: { ...snapshot, lines, subtotal: estimateSubtotal(lines) },
      markedPlans: captured.images,
    });
    return this.transactions.run(async (transaction): Promise<Buffer> => {
      await this.estimates.lockVersion(
        { ...request, version: input.version },
        transaction,
      );
      const prior = await this.repository.revision(
        request.id,
        input.version,
        transaction,
      );
      this.assertSameSamples(prior?.snapshot.samples ?? null, input.samples);
      await this.repository.addSketch(
        request.id,
        input.version,
        snapshot,
        pdf,
        transaction,
      );
      const persisted = await this.repository.getSketch(
        request.id,
        input.version,
        transaction,
      );
      if (!persisted) {
        throw new ConflictException('הסקיצה לא נשמרה');
      }

      return persisted;
    });
  }

  async currentSketch(request: IEstimateActor): Promise<Buffer> {
    const record = await this.estimates.requireVisible(request);
    const pdf = await this.repository.getSketch(record.id, record.version);
    if (!pdf) {
      throw new NotFoundException('טרם הופקה סקיצה לגרסה הנוכחית');
    }

    return pdf;
  }

  async approve(
    request: IEstimateActor,
    version: number,
  ): Promise<IEstimateView> {
    await this.transactions.run(async (transaction): Promise<void> => {
      const record = await this.estimates.lockVersion(
        { ...request, version },
        transaction,
      );
      const revision = await this.repository.revision(
        request.id,
        version,
        transaction,
      );
      if (record.architectDraft?.quotationOnApproval) {
        if (revision?.status !== ESTIMATE_STATUS.APPROVED) {
          await this.approveGeneratedEstimate(
            request,
            record,
            revision,
            transaction,
          );
        }
        return;
      }
      if (!revision) {
        throw new ConflictException('יש להפיק סקיצה לפני האישור');
      }

      await this.repository.approve(
        request.id,
        version,
        request.actor.id,
        transaction,
        record.architectDraft?.pricing
          ? record.architectDraft.quotationId
          : null,
      );
    });
    return this.estimates.get(request);
  }

  private async approveGeneratedEstimate(
    request: IEstimateActor,
    record: IEstimateRecord,
    revision: IEstimateRevision | null,
    transaction: Transaction,
  ): Promise<void> {
    const projectId = record.projectId;
    const project = projectId
      ? await this.projects.quotationSnapshot(projectId, transaction)
      : null;
    if (!projectId || !project?.customerId) {
      throw new ConflictException('יש לשייך לקוח לתיק לפני אישור כתב הכמויות');
    }
    if (record.questions.some((question) => question.answer === null)) {
      throw new ConflictException('יש להשלים את השאלות לבירור לפני האישור');
    }

    if (revision) {
      if (revision.snapshot.projectId !== projectId) {
        throw new ConflictException('התיק השתנה. יש ליצור מהדורה לאישור מחדש');
      }
      requirePricedLines(
        revision.snapshot.lines,
        'יש להוסיף שורות ולהשלים את כל המחירים לפני האישור',
      );
      const customerId = await this.quotationCustomer(
        revision.snapshot,
        projectId,
        transaction,
      );
      await this.repository.approve(
        record.id,
        record.version,
        request.actor.id,
        transaction,
      );
      await this.createLinkedDraft(
        request,
        revision,
        { projectId, customerId },
        transaction,
      );
      return;
    }

    const lines =
      record.architectDraft?.pricing?.lines ??
      (await this.pricing.calculate(record.areas, record.scope, transaction));
    requirePricedLines(
      lines,
      'יש להוסיף שורות ולהשלים את כל המחירים לפני האישור',
    );
    const plans = await this.repository.plans(record.id, transaction);
    const customer = await this.customers.getById(
      project.customerId,
      transaction,
    );
    const quotationId = await this.quotations.createEngineeringEstimateDraft(
      { projectId, customerId: customer.id, lines },
      request.actor,
      transaction,
    );
    await this.repository.addApprovedPlanRevision(
      {
        id: record.id,
        version: record.version,
        approverId: request.actor.id,
        quotationId,
        snapshot: {
          name: record.name,
          areaIds: [...new Set(lines.map((line) => line.areaId))],
          samples: [],
          projectId,
          projectName: project.name,
          customerId: customer.id,
          customerName: customer.name,
          lines,
          subtotal: estimateSubtotal(lines),
          rulesVersion: ENGINEERING_QUANTITY_RULES_VERSION,
          planIds: plans.map((plan) => plan.id),
          contents: {
            areas: record.areas,
            questions: record.questions,
            scope: record.scope,
            setupStep: record.setupStep,
          },
        },
      },
      transaction,
    );
  }

  async createQuotation(
    request: IEstimateActor,
    input: EstimateQuotationDto,
  ): Promise<{ quotationId: string }> {
    assertPermissions(
      request.actor,
      PERMISSIONS.QUOTATIONS_CREATE,
      PERMISSIONS.QUOTATIONS_READ,
    );
    return this.transactions.run(
      async (transaction): Promise<{ quotationId: string }> => {
        const record = await this.estimates.lockVersion(
          { ...request, version: input.version },
          transaction,
        );
        const revision = await this.repository.revision(
          record.id,
          record.version,
          transaction,
        );
        if (!revision || revision.status !== ESTIMATE_STATUS.APPROVED) {
          throw new ConflictException('יש לאשר את הסקיצה לפני יצירת הצעת מחיר');
        }

        if (revision.quotationUnavailable) {
          throw new ConflictException(
            'ההצעה המקושרת נמחקה. יש ליצור ולאשר מהדורה חדשה',
          );
        }

        if (revision.quotationId) {
          return { quotationId: revision.quotationId };
        }

        const projectId = revision.snapshot.projectId;
        if (!projectId) {
          throw new BadRequestException(
            'יש לשייך את האומדן לתיק וליצור מהדורה לאישור מחדש',
          );
        }
        const customerId = await this.quotationCustomer(
          revision.snapshot,
          projectId,
          transaction,
        );

        return this.createLinkedDraft(
          request,
          revision,
          { projectId, customerId },
          transaction,
        );
      },
    );
  }

  private async createLinkedDraft(
    request: IEstimateActor,
    revision: IEstimateRevision,
    context: {
      projectId: string;
      customerId: string;
    },
    transaction: Transaction,
  ): Promise<{ quotationId: string }> {
    const quotationId = await this.quotations.createEngineeringEstimateDraft(
      { ...context, lines: revision.snapshot.lines },
      request.actor,
      transaction,
    );
    await this.repository.linkQuotation(
      request.id,
      revision.version,
      quotationId,
      transaction,
    );
    return { quotationId };
  }

  async proposal(request: IEstimateActor): Promise<Buffer> {
    assertPermissions(
      request.actor,
      PERMISSIONS.QUOTATIONS_EXPORT,
      PERMISSIONS.QUOTATIONS_READ,
    );
    const record = await this.estimates.requireVisible(request);
    const revision = await this.repository.revision(record.id, record.version);
    if (
      !revision?.quotationId ||
      revision.status !== ESTIMATE_STATUS.APPROVED
    ) {
      throw new ConflictException('יש ליצור הצעת מחיר מהגרסה המאושרת');
    }

    const quotation = await this.quotations.getById(revision.quotationId);
    const projectChanged = quotation.projectId !== revision.snapshot.projectId;
    const customerChanged =
      revision.snapshot.customerId !== null &&
      quotation.customerId !== revision.snapshot.customerId;
    if (projectChanged || customerChanged) {
      throw new ConflictException(
        'הלקוח או התיק בהצעה השתנו. יש ליצור מהדורה חדשה של כתב הכמויות',
      );
    }

    const customer = await this.customers.getById(quotation.customerId);
    return this.documents.renderProposal(
      revision.snapshot,
      quotation,
      customer,
    );
  }

  private assertSameSamples(
    previous: IEstimateReviewSnapshot['samples'] | null,
    next: IEstimateReviewSnapshot['samples'],
  ): void {
    if (previous === null) {
      return;
    }

    const same =
      previous.length === next.length &&
      previous.every(
        ({ areaId, planId }, index): boolean =>
          areaId === next[index]?.areaId && planId === next[index]?.planId,
      );
    if (!same) {
      throw new ConflictException(
        'יש ליצור מהדורה חדשה לפני שינוי האזורים בסקיצה',
      );
    }
  }

  private async quotationCustomer(
    snapshot: IEstimateReviewSnapshot,
    projectId: string,
    transaction: Transaction,
  ): Promise<string> {
    if (!snapshot.customerId) {
      throw new ConflictException(
        'יש לשייך לקוח לתיק וליצור מהדורה לאישור מחדש',
      );
    }

    const project = await this.projects.quotationContext(
      projectId,
      transaction,
    );
    if (project.customerId !== snapshot.customerId) {
      throw new ConflictException(
        'הלקוח בתיק השתנה. יש ליצור מהדורה לאישור מחדש',
      );
    }

    return snapshot.customerId;
  }

  private async pairedSamples(
    id: string,
    input: EstimateSketchDto,
    areas: IEstimateReviewSnapshot['contents']['areas'],
    transaction: Transaction,
  ): Promise<IPairedSamples> {
    const images = await Promise.all(
      input.samples.map(async ({ areaId, planId }) => {
        const area = areas.find(
          (candidate): boolean => candidate.id === areaId,
        );
        const plan = await this.repository.getPlan(id, planId, transaction);
        const image =
          plan?.mimeType === ESTIMATE_PLAN_MIME.PNG ||
          plan?.mimeType === ESTIMATE_PLAN_MIME.JPEG;
        if (!area || !plan?.marked || !image) {
          throw new BadRequestException('יש לצרף תמונה מסומנת לכל אזור בסקיצה');
        }

        return {
          areaName: area.name,
          name: plan.name,
          mimeType: plan.mimeType,
          base64: plan.content.toString('base64'),
        };
      }),
    );
    return {
      areaIds: input.samples.map((sample): string => sample.areaId),
      images,
    };
  }
}
