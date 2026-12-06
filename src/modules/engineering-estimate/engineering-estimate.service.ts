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

import {
  hasPermission,
  assertPermissions,
} from '@Utilities/permission.utility';

import type {
  EstimatePreparationDto,
  ListEngineeringEstimatesDto,
  ReviewImportedEstimateRowDto,
  CreateEngineeringEstimateDto,
  UpdateEngineeringEstimateDto,
  PreviewEngineeringEstimateDto,
} from './dto/engineering-estimate.dto';

import {
  getUploadType,
  assertUploadContent,
} from '@Utilities/drive-upload-policy.utility';

import {
  ESTIMATE_SCOPE,
  ESTIMATE_LIMITS,
  ESTIMATE_STATUS,
  ESTIMATE_PLAN_MIME,
  ESTIMATE_SETUP_STEP,
} from './constants/engineering-estimate.constant';

import type {
  IEstimatePlan,
  IEstimateArea,
  IEstimateView,
  TEstimateScope,
  IEstimateRecord,
  IEstimatePreview,
  IEstimateSummary,
  IEstimateContents,
  IEstimatePlanSource,
} from './interfaces/engineering-estimate.interface';

import { Transaction } from 'sequelize';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { TIME_UNITS } from '@Constants/time.constant';
import { PAGINATION } from '@Constants/pagination.constant';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectService } from '@Modules/project/project.service';
import type { ICursorPage } from '@Interfaces/cursor-page.interface';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import type { IExtractedEstimateRow } from './estimate-import-reader.service';
import { EngineeringEstimateRepository } from './engineering-estimate.repository';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { isAutomaticQuotationProject } from '@Modules/quotation/constants/architect-quotation.constant';

interface IEstimateActor {
  id: string;
  actor: IAuthorizedUser;
}

interface IEstimateCommand extends IEstimateActor {
  version: number;
}

interface IEstimatePlanInput extends IEstimateCommand {
  name: string;
  marked: boolean;
  content: Buffer;
  source?: IEstimatePlanSource;
}

const ALLOWED_MIME: readonly string[] = Object.values(ESTIMATE_PLAN_MIME);
const MARKED_MIME: readonly string[] = [
  ESTIMATE_PLAN_MIME.PNG,
  ESTIMATE_PLAN_MIME.JPEG,
];

@Injectable()
export class EngineeringEstimateService {
  constructor(
    private readonly repository: EngineeringEstimateRepository,
    private readonly transactions: DatabaseTransactionService,
    private readonly projects: ProjectService,
    private readonly projectDrive: ProjectDriveService,
    private readonly pricing: EstimatePricingService,
  ) {}

  async list(
    actor: IAuthorizedUser,
    query: ListEngineeringEstimatesDto,
  ): Promise<ICursorPage<IEstimateSummary>> {
    const page = await this.repository.list({
      actorId: actor.id,
      projectId: query.projectId ?? null,
      canReview: hasPermission(
        actor,
        PERMISSIONS.ENGINEERING_ESTIMATES_APPROVE,
      ),
      canReadProjects: hasPermission(actor, PERMISSIONS.PROJECTS_READ),
      batchCursor: query.batchCursor ?? null,
      batchSize: query.batchSize ?? PAGINATION.DEFAULT_BATCH_SIZE,
    });
    const items = await this.transactions.run(
      async (transaction): Promise<IEstimateSummary[]> => {
        const summaries: IEstimateSummary[] = [];
        for (const { areas, scope, snapshotSubtotal, ...item } of page.items) {
          summaries.push({
            ...item,
            subtotal:
              snapshotSubtotal ??
              (await this.draftSubtotal(areas, scope, transaction)),
          });
        }

        return summaries;
      },
    );
    return { nextCursor: page.nextCursor, items };
  }

  private async draftSubtotal(
    areas: IEstimateArea[],
    scope: TEstimateScope,
    transaction: Transaction,
  ): Promise<string | null> {
    try {
      return estimateSubtotal(
        await this.pricing.calculate(areas, scope, transaction),
      );
    } catch {
      return null;
    }
  }

  async get(request: IEstimateActor): Promise<IEstimateView> {
    return this.view(await this.requireVisible(request), request.actor);
  }

  async create(
    input: CreateEngineeringEstimateDto,
    actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    const projectId = input.projectId ?? null;
    await this.requireProject(projectId, actor, undefined, true);
    const record: IEstimateRecord = {
      id: input.requestId ?? randomUUID(),
      name: input.name.trim(),
      projectId,
      version: 1,
      createdById: actor.id,
      updatedAt: new Date(),
      scope: input.scope ?? ESTIMATE_SCOPE.HVAC,
      preparationStep: 1,
      setupStep: ESTIMATE_SETUP_STEP.PROJECT,
      areas: input.areas ?? [],
      questions: [],
    };
    this.validateContents(record);
    const created = await this.transactions.run(
      async (transaction): Promise<IEstimateRecord> => {
        if (input.requestId) {
          await this.transactions.lockKey(
            `engineering-estimate:${record.id}`,
            transaction,
          );
          const existing = await this.repository.find(record.id, transaction);
          if (existing) {
            if (
              existing.createdById !== actor.id ||
              existing.projectId !== projectId
            ) {
              throw new ConflictException('לא ניתן להשתמש שוב במזהה הבקשה');
            }
            return existing;
          }
        }
        await this.pricing.calculate(record.areas, record.scope, transaction);
        await this.repository.insert(record, transaction);
        return record;
      },
    );
    return this.view(created, actor);
  }

  async importBill(
    projectId: string,
    id: string,
    name: string,
    actor: IAuthorizedUser,
    extract: () => Promise<IExtractedEstimateRow[]>,
  ): Promise<IEstimateView> {
    await this.requireProject(projectId, actor, undefined, true);
    const assertSameImport = (record: IEstimateRecord): void => {
      if (
        record.projectId !== projectId ||
        record.createdById !== actor.id ||
        !record.architectDraft?.importedRows
      ) {
        throw new ConflictException('לא ניתן להשתמש שוב במזהה הבקשה');
      }
    };
    const existing = await this.repository.find(id);
    if (existing) {
      assertSameImport(existing);
      return this.view(existing, actor);
    }
    const extracted = await extract();
    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        `engineering-estimate:${id}`,
        transaction,
      );
      const previous = await this.repository.find(id, transaction);
      if (previous) {
        assertSameImport(previous);
        return;
      }
      await this.requireProject(projectId, actor, transaction, true);
      const area: IEstimateArea = {
        id: randomUUID(),
        name: 'שורות מהקובץ',
        repeatCount: 1,
        lines: [],
      };
      const importedRows = await this.pricing.matchImportedRows(
        extracted.map((row) => ({
          ...row,
          id: randomUUID(),
          catalogueItemId: null,
          reviewedQuantity: row.quantity,
        })),
        transaction,
      );
      const lines = await this.pricing.priceImportedRows(
        area,
        importedRows,
        transaction,
      );
      await this.repository.insert(
        {
          id,
          projectId,
          version: 1,
          updatedAt: new Date(),
          createdById: actor.id,
          name: `כתב כמויות מקובץ · ${name}`.slice(0, ESTIMATE_LIMITS.NAME),
          scope: ESTIMATE_SCOPE.HVAC,
          setupStep: ESTIMATE_SETUP_STEP.COMPLETE,
          preparationStep: 1,
          areas: [area],
          questions: [],
          architectDraft: {
            version: 1,
            quotationId: null,
            quotationOnApproval: true,
            importedRows,
            pricing: { lines, subtotal: estimateSubtotal(lines) },
          },
        },
        transaction,
      );
    });
    return this.get({ id, actor });
  }

  async reviewImportedRow(
    request: IEstimateActor,
    rowId: string,
    input: ReviewImportedEstimateRowDto,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const record = await this.lockVersion(
        { ...request, version: input.version },
        transaction,
      );
      const draft = record.architectDraft;
      if (!draft?.importedRows?.some(({ id }) => id === rowId)) {
        throw new NotFoundException('שורת ייבוא לא נמצאה');
      }
      if (
        await this.repository.revision(record.id, record.version, transaction)
      ) {
        throw new ConflictException('לא ניתן לערוך כתב כמויות שאושר');
      }
      if (Number(input.quantity) <= 0)
        throw new BadRequestException('נדרשת כמות חיובית');
      const importedRows = draft.importedRows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              catalogueItemId: input.catalogueItemId,
              reviewedQuantity: input.quantity,
            }
          : row,
      );
      const lines = await this.pricing.priceImportedRows(
        record.areas[0],
        importedRows,
        transaction,
      );
      const index = importedRows.findIndex(({ id }) => id === rowId);
      if (!lines[index]?.catalogueItemId || lines[index].unitPrice === null) {
        throw new BadRequestException('יש לבחור פריט קטלוג פעיל ומתומחר');
      }
      const version = record.version + 1;
      await this.repository.update(
        {
          ...record,
          version,
          updatedAt: new Date(),
          architectDraft: {
            ...draft,
            version,
            importedRows,
            pricing: { lines, subtotal: estimateSubtotal(lines) },
          },
        },
        transaction,
      );
    });
  }

  async preview(
    input: PreviewEngineeringEstimateDto,
  ): Promise<IEstimatePreview> {
    this.validateContents({ areas: input.areas, questions: [] });
    return this.transactions.run(
      async (transaction): Promise<IEstimatePreview> => {
        const lines = await this.pricing.calculate(
          input.areas,
          input.scope,
          transaction,
        );
        return { lines, subtotal: estimateSubtotal(lines) };
      },
    );
  }

  async update(
    request: IEstimateActor,
    input: UpdateEngineeringEstimateDto,
  ): Promise<IEstimateView> {
    await this.transactions.run(async (transaction): Promise<void> => {
      const record = await this.lockVersion(
        { ...request, version: input.version },
        transaction,
      );
      if (record.architectDraft?.importedRows) {
        throw new ConflictException('יש לערוך שורות מיובאות במסך בדיקת הייבוא');
      }
      const requestedProject = input.projectId;
      const changesProject =
        requestedProject === null || typeof requestedProject === 'string';
      const projectId = changesProject ? requestedProject : record.projectId;
      if (record.projectId && projectId === null) {
        throw new ConflictException('יש לשייך את כתב הכמויות לתיק');
      }

      const reassigningProject = projectId !== record.projectId;
      if (
        reassigningProject &&
        (await this.repository.hasCopiedPlans(record.id, transaction))
      ) {
        throw new ConflictException(
          'אי אפשר לשנות את התיק לאחר צירוף תוכנית ממנו',
        );
      }

      await this.requireProject(
        projectId,
        request.actor,
        transaction,
        reassigningProject,
      );
      const areas = input.areas ?? record.areas;
      const questions = input.questions ?? record.questions;
      this.validateContents({ areas, questions });

      const scope = input.scope ?? record.scope;
      const architectDraft =
        record.architectDraft && !reassigningProject
          ? { ...record.architectDraft }
          : undefined;
      if (
        architectDraft &&
        (scope !== record.scope ||
          (input.areas &&
            !isDeepStrictEqual(structuredClone(areas), record.areas)))
      ) {
        delete architectDraft.pricing;
      }
      if (
        architectDraft?.quotationId &&
        !(await this.repository.liveGeneratedQuotation(
          architectDraft.quotationId,
          projectId,
          transaction,
        ))
      )
        architectDraft.quotationId = null;
      if (!architectDraft?.pricing)
        await this.pricing.calculate(areas, scope, transaction);
      await this.repository.update(
        {
          ...record,
          architectDraft,
          preparationStep: reassigningProject ? 1 : record.preparationStep,
          projectId,
          scope,
          areas,
          questions: questions.map((question) => ({
            ...question,
            answer: question.answer ?? null,
          })),
          setupStep: input.setupStep ?? record.setupStep,
          name: input.name?.trim() ?? record.name,
          version: record.version + 1,
          updatedAt: new Date(),
        },
        transaction,
      );
    });
    return this.get(request);
  }

  async advancePreparation(
    request: IEstimateActor,
    input: EstimatePreparationDto,
  ): Promise<IEstimateView> {
    assertPermissions(
      request.actor,
      input.nextStep === 3
        ? PERMISSIONS.ENGINEERING_ESTIMATES_APPROVE
        : PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
    );
    await this.transactions.run(async (transaction) => {
      const record = await this.lockVersion(
        { ...request, version: input.version },
        transaction,
      );
      const current = record.preparationStep ?? 1;
      const revision = await this.repository.revision(
        record.id,
        record.version,
        transaction,
      );
      if (revision || input.nextStep !== current + 1) {
        throw new ConflictException(
          'שלב כתב הכמויות השתנה. יש לרענן ולנסות שוב',
        );
      }
      if (!record.projectId)
        throw new BadRequestException('יש לבחור תיק לפני המשך העבודה');
      if (
        input.nextStep === 5 &&
        record.questions.some((question) => question.answer === null)
      ) {
        throw new BadRequestException(
          'יש להשלים את השאלות לבירור לפני המעבר לתיקון',
        );
      }
      await this.repository.update(
        {
          ...record,
          preparationStep: input.nextStep,
          version: record.version + 1,
          updatedAt: new Date(),
        },
        transaction,
      );
    });
    return this.get(request);
  }

  async addPlan({
    content,
    marked,
    source,
    name,
    ...request
  }: IEstimatePlanInput): Promise<IEstimateView> {
    const type = getUploadType(name, content.length);
    const allowed = marked ? MARKED_MIME : ALLOWED_MIME;
    const maxBytes = marked
      ? ESTIMATE_LIMITS.MARKED_BYTES
      : ESTIMATE_LIMITS.PLAN_BYTES;
    if (!allowed.includes(type.mimeType) || content.length > maxBytes) {
      throw new BadRequestException('סוג או גודל התוכנית אינו נתמך');
    }

    assertUploadContent(type, content);
    await this.transactions.run(async (transaction): Promise<void> => {
      const record = await this.lockVersion(request, transaction);
      if (source && source.projectId !== record.projectId) {
        throw new ConflictException('התיק שאליו משויך כתב הכמויות השתנה');
      }

      const plans = await this.repository.plans(record.id, transaction);
      if (plans.length >= ESTIMATE_LIMITS.PLANS) {
        throw new BadRequestException('הגעת למספר התוכניות המרבי');
      }

      await this.repository.addPlan(
        record.id,
        {
          id: randomUUID(),
          content,
          name,
          marked,
          mimeType: type.mimeType,
          source: source ?? null,
        },
        transaction,
      );
      await this.repository.update(
        { ...record, version: record.version + 1, updatedAt: new Date() },
        transaction,
      );
    });
    return this.get(request);
  }

  async linkPlan(
    request: IEstimateCommand,
    fileId: string,
  ): Promise<IEstimateView> {
    assertPermissions(
      request.actor,
      PERMISSIONS.DRIVE_READ,
      PERMISSIONS.PROJECTS_READ,
    );
    const record = await this.requireVisible(request);
    if (!record.projectId || record.version !== request.version) {
      throw new ConflictException('יש לבחור תיק ולרענן את כתב הכמויות');
    }

    const projectId = record.projectId;
    const files = await this.projectDrive.listProjectFiles(projectId);
    const file = files.find((candidate) => candidate.id === fileId);
    if (!file?.name) {
      throw new NotFoundException('התוכנית לא נמצאה בתיק');
    }

    const content = await this.projectDrive.downloadProjectFile({
      projectId,
      fileId,
      maxBytes: ESTIMATE_LIMITS.PLAN_BYTES,
      signal: AbortSignal.timeout(30 * TIME_UNITS.SECOND_MS),
    });
    return this.addPlan({
      ...request,
      name: file.name,
      content,
      marked: false,
      source: { projectId, fileId },
    });
  }

  async downloadPlan(
    request: IEstimateActor,
    planId: string,
  ): Promise<IEstimatePlan & { content: Buffer }> {
    const record = await this.requireVisible(request);
    const plan = await this.repository.getPlan(request.id, planId);
    if (!plan) {
      throw new NotFoundException('התוכנית לא נמצאה');
    }

    if (plan.source) {
      const canReadDrive = hasPermission(request.actor, PERMISSIONS.DRIVE_READ);
      const sameProject = plan.source.projectId === record.projectId;
      if (!canReadDrive || !sameProject) {
        throw new NotFoundException('התוכנית לא נמצאה');
      }
    }

    return plan;
  }

  async requireVisible(
    { id, actor }: IEstimateActor,
    transaction?: Transaction,
  ): Promise<IEstimateRecord> {
    const record = await this.repository.find(id, transaction);
    const canReview = hasPermission(
      actor,
      PERMISSIONS.ENGINEERING_ESTIMATES_APPROVE,
    );
    if (!record || (record.createdById !== actor.id && !canReview)) {
      throw new NotFoundException('כתב הכמויות לא נמצא');
    }

    assertPermissions(actor, PERMISSIONS.ENGINEERING_ESTIMATES_READ);
    await this.requireProject(record.projectId, actor, transaction);
    return record;
  }

  async lockVersion(
    request: IEstimateCommand,
    transaction: Transaction,
  ): Promise<IEstimateRecord> {
    await this.transactions.lockKey(
      `engineering-estimate:${request.id}`,
      transaction,
    );
    const record = await this.requireVisible(request, transaction);
    if (record.version !== request.version) {
      throw new ConflictException('כתב הכמויות השתנה. יש לרענן ולנסות שוב');
    }

    return record;
  }

  private validateContents({
    areas,
    questions,
  }: Pick<IEstimateContents, 'areas' | 'questions'>): void {
    const areaIds = areas.map((area): string => area.id);
    const lineIds = areas.flatMap((area): string[] =>
      area.lines.map((line): string => line.id),
    );
    const questionIds = questions.map((question): string => question.id);
    const duplicates = [areaIds, lineIds, questionIds].some(
      (ids): boolean => new Set(ids).size !== ids.length,
    );
    const invalidAnswers = questions.some(
      ({ answer, options }): boolean =>
        answer != null && !options.includes(answer),
    );
    if (duplicates || invalidAnswers) {
      throw new BadRequestException('נמצאו שורות כפולות או תשובה שאינה ברשימה');
    }
  }

  private async requireProject(
    projectId: string | null,
    actor: IAuthorizedUser,
    transaction?: Transaction,
    largeOnly = false,
  ): Promise<void> {
    if (projectId === null) {
      return;
    }

    assertPermissions(actor, PERMISSIONS.PROJECTS_READ);
    const project = await this.projects.quotationSnapshot(
      projectId,
      transaction,
    );
    if (largeOnly && !isAutomaticQuotationProject(project)) {
      throw new BadRequestException(
        'כתב כמויות זמין רק בפרויקטים גדולים (בנייה רוויה ומסחרי)',
      );
    }
  }

  private view(
    record: IEstimateRecord,
    actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    return this.transactions.run(
      async (transaction): Promise<IEstimateView> => {
        const revision = await this.repository.revision(
          record.id,
          record.version,
          transaction,
        );
        const canReadDrive = hasPermission(actor, PERMISSIONS.DRIVE_READ);
        const plans = await this.repository.plans(
          record.id,
          transaction,
          canReadDrive,
        );
        const { architectDraft, createdById, ...view } = record;
        const generatedQuotation =
          revision?.status !== ESTIMATE_STATUS.APPROVED &&
          architectDraft?.quotationId &&
          (await this.repository.liveGeneratedQuotation(
            architectDraft.quotationId,
            record.projectId,
            transaction,
          ))
            ? architectDraft.quotationId
            : null;
        const lines =
          revision?.snapshot.lines ??
          architectDraft?.pricing?.lines ??
          (await this.pricing.calculate(
            record.areas,
            record.scope,
            transaction,
          ));
        const status = revision?.status ?? ESTIMATE_STATUS.DRAFT;
        const quotationProject =
          status === ESTIMATE_STATUS.APPROVED &&
          record.projectId &&
          !revision?.quotationId
            ? await this.projects.quotationContext(
                record.projectId,
                transaction,
              )
            : null;
        void createdById;
        return {
          ...view,
          plans,
          generatedFromPlans:
            architectDraft?.quotationOnApproval === true &&
            !architectDraft.importedRows,
          importedRows: architectDraft?.importedRows,
          lines,
          subtotal: estimateSubtotal(lines),
          status,
          approvedVersion:
            status === ESTIMATE_STATUS.APPROVED ? record.version : null,
          quotationId: revision?.quotationUnavailable
            ? null
            : (revision?.quotationId ?? generatedQuotation),
          quotationUnavailable: Boolean(
            revision?.quotationUnavailable ||
            (revision?.status !== ESTIMATE_STATUS.APPROVED &&
              architectDraft?.quotationId &&
              !generatedQuotation),
          ),
          automaticQuotation: Boolean(
            quotationProject && isAutomaticQuotationProject(quotationProject),
          ),
          quotationCustomerId: revision?.snapshot.customerId ?? null,
        };
      },
    );
  }
}
