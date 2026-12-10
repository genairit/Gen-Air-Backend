import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import {
  SaveQuotationDto,
  CreateQuotationDto,
  CancelQuotationDto,
  RejectQuotationDto,
  QuotationVersionDto,
  UpdateSalesAgentDto,
  QuotationTransitionDto,
  AcknowledgeWarningsDto,
  QuotationCancellationDto,
} from './dto/save-quotation.dto';

import {
  hasPermission,
  assertPermissions,
} from '@Utilities/permission.utility';

import {
  USER_ROLES,
  ENGINEERING_USER_ROLES,
} from '@Constants/user-role.constant';

import {
  decodeQuotationCursor,
  encodeQuotationCursor,
} from './utilities/quotation-cursor.utility';

import {
  ITaskQuotationResult,
  ITaskQuotationContextResponse,
} from './interfaces/task-quotation.interface';

import {
  quotationItemSnapshot,
  validateQuotationAccessories,
} from './utilities/quotation-selection.utility';

import {
  AUTOMATIC_QUOTATION_MESSAGE,
  isAutomaticQuotationProject,
} from './constants/architect-quotation.constant';

import {
  quotationView,
  quotationWarnings,
} from './utilities/quotation-calculation.utility';

import type {
  IQuotationView,
  IQuotationDocument,
  IQuotationDetailView,
  IProjectQuotationPage,
  IQuotationApartmentOptions,
} from './interfaces/quotation-document.interface';

import {
  quotationActorName,
  appendQuotationCancellation,
  hasApprovedQuotationSnapshot,
  restoreQuotationCancellation,
} from './utilities/quotation-cancellation.utility';

import {
  MAX_SECTIONS,
  QUOTATION_KIND,
  QUOTATION_STATUS,
  ORDER_CANCEL_REASON,
  MAX_ITEMS_PER_SECTION,
  WARNING_SCOPE_VERSION,
  type TQuotationStatus,
  QUOTATION_CANCELLATION_KIND,
  QUOTATION_AGENT_ELIGIBLE_ROLES,
  type TQuotationCancellationKind,
  MAX_QUOTATION_CANCELLATION_REASON_LENGTH,
} from '@Modules/quotation/constants/quotation.constant';

import {
  sortApartments,
  toQuotationApartment,
} from '@Modules/quotation-project/utilities/quotation-apartment.utility';

import Decimal from 'decimal.js';
import { Transaction } from 'sequelize';
import { OpenOrderDto } from './dto/open-order.dto';
import { createHash, randomUUID } from 'node:crypto';
import { Quotation } from './entities/quotation.entity';
import { UserService } from '@Modules/user/user.service';
import { QuotationRepository } from './quotation.repository';
import { architectQuoteSection } from './architect-catalogue';
import { CloneQuotationDto } from './dto/clone-quotation.dto';
import type { GetQuotationsDto } from './dto/get-quotations.dto';
import { CATALOGUE_STATUS } from './constants/quotation.constant';
import { QUOTATION_BRANDS } from './constants/quotation.constant';
import { DEFAULT_VAT_RATE } from './constants/quotation.constant';
import { ProjectService } from '@Modules/project/project.service';
import type { IQuotation } from './interfaces/quotation.interface';
import type { DeleteQuotationDto } from './dto/delete-quotation.dto';
import { CustomerService } from '@Modules/customer/customer.service';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import { HTTP_ERROR_CODES } from '@Constants/http-error-code.constant';
import { UserRoleService } from '@Modules/user-role/user-role.service';
import { defaultSaleType } from './utilities/quotation-sale-type.utility';
import type { SetApartmentLinksDto } from './dto/set-apartment-links.dto';
import { QuotationSelectionService } from './quotation-selection.service';
import { QuotationOrderTaskService } from './quotation-order-task.service';
import { TaskQuotationLinksService } from './task-quotation-links.service';
import { getHttpErrorPayload } from '@Utilities/http-error-payload.utility';
import type { GetQuotationCountsDto } from './dto/get-quotation-counts.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import type { IQuotationSalesAgent } from './interfaces/quotation.interface';
import { toProjectQuotationView } from './utilities/quotation-sharing.utility';
import { quotationPaymentIssues } from './utilities/quotation-payment.utility';
import { PERMISSIONS, PermissionType } from '@Constants/authorization.constant';
import type { GetProjectQuotationsDto } from './dto/get-project-quotations.dto';
import { QuotationApprovalTaskService } from './quotation-approval-task.service';
import { resolveQuotationBrandGroups } from './utilities/quotation-brand.utility';
import { salesAgentDisplayName } from './utilities/quotation-sales-agent.utility';
import { QUOTATION_SHARING_MESSAGES } from './constants/quotation-sharing.constant';
import { RecommendedCloneQuotationDto } from './dto/recommended-clone-quotation.dto';
import { QUOTATION_LIFECYCLE_ACTION } from './constants/quotation-lifecycle.constant';
import { IQuotationCloneIssue } from './interfaces/quotation-clone-command.interface';
import { QuotationRuleService } from '@Modules/quotation-rule/quotation-rule.service';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import { QuotationItemService } from '@Modules/quotation-item/quotation-item.service';
import { PublicationService } from '@Modules/quotation-publication/publication.service';
import { isCompatible } from '@Modules/catalogue-item/utilities/catalogue-ranking.utility';
import type { QuotationLifecycleActionType } from './constants/quotation-lifecycle.constant';
import type { IQuotationStatusCounts } from './interfaces/quotation-status-counts.interface';
import { CUSTOMER_PROJECT_KINDS } from '@Modules/project/constants/customer-project.constant';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { customerPaymentSnapshot } from '@Modules/customer/utilities/customer-payment.utility';
import { QuotationProjectService } from '@Modules/quotation-project/quotation-project.service';
import { QuotationSectionService } from '@Modules/quotation-section/quotation-section.service';
import type { IQuotationItem } from '@Modules/quotation-item/interfaces/quotation-item.interface';
import { validateRuleConfiguration } from '@Modules/quotation-rule/utilities/quotation-rule.utility';
import type { IPublicationSummary } from '@Modules/quotation-publication/interfaces/publication.interface';
import type { IEstimateLine } from '@Modules/engineering-estimate/interfaces/engineering-estimate.interface';
import type { IQuotationPrimaryProject } from '@Modules/quotation-project/interfaces/quotation-project.interface';
import type { IQuotationCloneTransactionRequest } from './interfaces/quotation-clone-transaction-request.interface';

type TQuotationCancellationRecord = Pick<
  IQuotation,
  'id' | 'version' | 'status' | 'cancellationHistory'
>;

interface ICancelQuotationInput {
  reason: string;
  actorId: string;
  actorName: string;
  cancelledAt: string;
  transaction: Transaction;
  kind: TQuotationCancellationKind;
  quotation: TQuotationCancellationRecord;
}

interface IQuotationLifecycleInput {
  actor: IUser;
  reason?: string | null;
  transaction: Transaction;
  toStatus: TQuotationStatus;
  permission?: PermissionType;
  current: IQuotationDocument;
  action: QuotationLifecycleActionType;
}

@Injectable()
export class QuotationService {
  constructor(
    private readonly repository: QuotationRepository,
    private readonly rules: QuotationRuleService,
    private readonly sections: QuotationSectionService,
    private readonly items: QuotationItemService,
    private readonly catalogue: CatalogueItemService,
    private readonly selection: QuotationSelectionService,
    private readonly customers: CustomerService,
    private readonly projects: ProjectService,
    private readonly links: QuotationProjectService,
    private readonly transactions: DatabaseTransactionService,
    private readonly users: UserService,
    private readonly userRoles: UserRoleService,
    private readonly taskLinks: TaskQuotationLinksService,
    private readonly publications: PublicationService,
    private readonly orderTasks: QuotationOrderTaskService,
    private readonly approvalTasks: QuotationApprovalTaskService,
  ) {}
  statusCounts(
    query: GetQuotationCountsDto,
    actorId: string,
  ): Promise<IQuotationStatusCounts> {
    return this.repository.statusCounts(
      query.search ?? '',
      query.mine ? actorId : null,
      query.archived === 'true',
    );
  }
  async setArchived(id: string, archived: boolean): Promise<void> {
    if (!(await this.repository.setArchived(id, archived))) {
      throw new ConflictException(
        'לא ניתן להעביר לארכיון הצעה שממתינה לבדיקה או שאינה קיימת',
      );
    }
  }
  lifecycleLog(id: string): ReturnType<QuotationRepository['lifecycleLog']> {
    return this.repository.lifecycleLog(id);
  }

  unseenOrders(): ReturnType<QuotationRepository['unseenOrders']> {
    return this.repository.unseenOrders();
  }
  async markBillingSeen(id: string, userId: string): Promise<void> {
    await this.repository.markBillingSeen(id, userId);
  }
  async salesAgents(): Promise<IQuotationSalesAgent[]> {
    const idsByRole = await Promise.all(
      QUOTATION_AGENT_ELIGIBLE_ROLES.map((role) =>
        this.userRoles.findUserIdsByRole(role),
      ),
    );
    const eligibleUserIds = [...new Set(idsByRole.flat())];
    const eligibleUsers = await this.users.findByIds(eligibleUserIds);

    return eligibleUsers.map(({ id, firstName, lastName, employeeNumber }) => ({
      id,
      firstName,
      lastName,
      employeeNumber,
    }));
  }
  async list(
    query: GetQuotationsDto,
    actorId: string,
  ): Promise<{
    items: IQuotationView[];
    nextCursor: string | null;
  }> {
    const cursor = decodeQuotationCursor(query);
    return this.transactions.readSnapshot(async (transaction) => {
      const rows = await this.repository.list(
        {
          ...query,
          projectId: null,
          mineUserId: query.mine ? actorId : null,
          archived: query.archived === 'true',
          followUp: query.followUp === 'true',
        },
        cursor,
        transaction,
      );
      return this.toPage(rows, query, transaction);
    });
  }
  async listByProject(
    projectId: string,
    query: GetProjectQuotationsDto,
  ): Promise<IProjectQuotationPage> {
    await this.projects.getById(projectId);
    const cursor = decodeQuotationCursor(query);
    return this.transactions.readSnapshot(async (transaction) => {
      const rows = await this.repository.list(
        { batchSize: query.batchSize, projectId },
        cursor,
        transaction,
      );
      const total = await this.repository.countByProject(
        projectId,
        transaction,
      );
      const page = await this.toPage(rows, query, transaction);
      const ids = page.items.map((view) => view.id);
      const primaryProjects = await this.links.primaryProjects(
        ids,
        transaction,
      );
      const apartmentLinks = await this.links.apartmentLinks(ids, transaction);
      const customerStates = await this.repository.customerStates(
        page.items
          .filter((view) => view.status === QUOTATION_STATUS.APPROVED)
          .map((view) => view.id),
        transaction,
      );
      const items = page.items.map((view) => ({
        customerState: customerStates.get(view.id) ?? null,
        ...toProjectQuotationView({
          view,
          projectId,
          primaryProject: primaryProjects.get(view.id) ?? null,
          apartmentLinks: apartmentLinks.get(view.id) ?? [],
        }),
      }));
      return { items, total, nextCursor: page.nextCursor };
    });
  }
  async document(
    id: string,
    transaction?: Transaction,
  ): Promise<IQuotationDocument> {
    if (transaction) {
      await this.publications.lock(id, transaction);
    }
    const quotation = await this.requireQuotation(id, transaction);
    const primaryProject = await this.links.primaryProject(id, transaction);
    const sections = await this.sections.list([id], transaction);
    const items = await this.items.list(
      sections.map((section) => section.id),
      transaction,
    );
    return {
      ...quotation.toJSON(),
      projectId: primaryProject?.id ?? null,
      ruleConfigFingerprint: validateRuleConfiguration(
        quotation.ruleConfiguration,
      ).fingerprint,
      sections: sections.map((section) => ({
        ...section.toJSON(),
        items: items
          .filter((item) => item.sectionId === section.id)
          .map((item) => item.toJSON()),
      })),
    };
  }
  async getById(id: string): Promise<IQuotationDetailView> {
    return this.transactions.run(async (transaction) => {
      const quotation = await this.document(id, transaction);
      const salesAgent = quotation.salesAgentId
        ? await this.users.findByIdIncludingDeleted(
            quotation.salesAgentId,
            transaction,
          )
        : null;
      const configuration = hasApprovedQuotationSnapshot(quotation)
        ? {
            rules: quotation.ruleConfiguration,
            fingerprint: quotation.ruleConfigFingerprint,
          }
        : await this.rules.configuration(transaction);
      const current = hasApprovedQuotationSnapshot(quotation)
        ? quotation
        : await this.currentCatalogueState(quotation, transaction);
      const primaryProject = await this.links.primaryProject(id, transaction);
      const apartmentLinks = await this.links.apartmentLinks([id], transaction);
      return {
        ...quotationView({
          ...current,
          ruleConfiguration: configuration.rules,
          ruleConfigFingerprint: configuration.fingerprint,
          acknowledgedWarnings:
            configuration.fingerprint === quotation.ruleConfigFingerprint
              ? quotation.acknowledgedWarnings
              : [],
        }),
        lifecycleHistory: await this.repository.lifecycleHistory(
          id,
          transaction,
        ),
        primaryProject,
        apartmentLinks: apartmentLinks.get(id) ?? [],
        salesAgentName: salesAgent ? salesAgentDisplayName(salesAgent) : null,
      };
    });
  }
  async publicationSummary(
    id: string,
    actor: IAuthorizedUser,
  ): Promise<IPublicationSummary> {
    const quotation = await this.getForActor(id, actor);
    const mayReadFiles =
      hasPermission(actor, PERMISSIONS.PROJECTS_READ) &&
      hasPermission(actor, PERMISSIONS.DRIVE_READ);
    return this.publications.summary(
      id,
      quotation.projectId,
      mayReadFiles,
      actor.permissions,
    );
  }
  async retryPublication(
    id: string,
    input: { cycleId: string; generation: number },
    actor: IAuthorizedUser,
  ): Promise<IPublicationSummary> {
    await this.getForActor(id, actor);
    await this.publications.retry(
      id,
      input.cycleId,
      input.generation,
      actor.permissions,
    );
    return this.publicationSummary(id, actor);
  }
  async getForActor(
    id: string,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    const quotation = await this.getById(id);
    return this.projectDetailsForActor(quotation, actor);
  }
  async projectDetailsForActor(
    quotation: IQuotationDetailView,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    const metadata = await this.taskLinks.metadata(quotation.id, actor);
    if (hasPermission(actor, PERMISSIONS.PROJECTS_READ)) {
      return { ...quotation, ...metadata };
    }

    return {
      ...quotation,
      ...metadata,
      primaryProject: null,
      apartmentLinks: [],
    };
  }
  async apartmentOptions(id: string): Promise<IQuotationApartmentOptions> {
    await this.requireQuotation(id);
    const building = await this.requireBuilding(id);
    const apartments = await this.projects.listBuildingApartments(building.id);
    return {
      building,
      apartments: sortApartments(apartments.map(toQuotationApartment)),
    };
  }
  async setApartmentLinks(
    id: string,
    input: SetApartmentLinksDto,
  ): Promise<IQuotationDetailView> {
    await this.transactions.run(async (transaction) => {
      const current = await this.requireQuotation(id, transaction);
      if (current.status !== QUOTATION_STATUS.APPROVED) {
        throw new ConflictException(QUOTATION_SHARING_MESSAGES.NOT_APPROVED);
      }

      const savedLinks = await this.links.apartmentLinks([id], transaction);
      const savedIds =
        savedLinks.get(id)?.map((link) => link.apartmentId) ?? [];
      const expectedIds = input.expectedApartmentIds;
      const linksChanged =
        savedIds.length !== expectedIds.length ||
        savedIds.some((apartmentId) => !expectedIds.includes(apartmentId));
      if (linksChanged) {
        throw new ConflictException(QUOTATION_SHARING_MESSAGES.LINKS_CHANGED);
      }

      const building = await this.requireBuilding(id, transaction);
      const linkableIds = await this.linkableApartmentIds(
        { quotationId: id, buildingId: building.id },
        transaction,
      );
      const hasUnrelatedApartment = input.apartmentIds.some(
        (apartmentId) => !linkableIds.has(apartmentId),
      );
      if (hasUnrelatedApartment) {
        throw new BadRequestException(
          QUOTATION_SHARING_MESSAGES.UNRELATED_APARTMENT,
        );
      }

      await this.links.replaceApartmentLinks(
        id,
        input.apartmentIds,
        transaction,
      );
    });
    return this.getById(id);
  }
  async create(
    input: CreateQuotationDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    const id = await this.transactions.run((transaction) =>
      this.createDraft(input, actor, transaction),
    );
    return this.getById(id);
  }
  async createDraft(
    input: CreateQuotationDto,
    actor: IAuthorizedUser,
    transaction: Transaction,
    customerNote = '',
  ): Promise<string> {
    await this.validateSalesAgent(
      input.salesAgentId ?? null,
      actor,
      transaction,
    );
    const customer = await this.customers.getById(
      input.customerId,
      transaction,
    );
    const payment = customerPaymentSnapshot(customer);
    await this.validateProject(input.customerId, input.projectId, transaction);
    const defaults = await this.repository.saleTypeContext(
      customer.id,
      input.projectId ?? null,
      transaction,
    );
    const id = randomUUID();
    const configuration = await this.rules.configuration(transaction);
    const date = new Date().toISOString().slice(0, 10);
    const prefix = date.slice(2, 7).replace('-', '');
    await this.transactions.lockKey(`quotation-number:${prefix}`, transaction);
    await this.repository.create(
      {
        id,
        ruleConfiguration: configuration.rules,
        number: await this.repository.nextNumber(prefix, transaction),
        customerId: customer.id,
        salesAgentId: input.salesAgentId ?? null,
        status: QUOTATION_STATUS.DRAFT,
        cancelledFromStatus: null,
        cancellationHistory: [],
        rejectionHistory: [],
        date,
        brand: '',
        brands: [],
        warningScopeVersion: WARNING_SCOPE_VERSION.PER_SYSTEM,
        ...payment,
        paymentTermsNote: '',
        saleType: defaultSaleType({
          ...defaults,
          customerPaymentTerms: customer.paymentTerms,
          clientKind: customer.clientKind,
        }),
        developerPercent: defaults?.developerPercent ?? '0',
        discountPercent: '0',
        targetPretaxAmount: null,
        vatRate: DEFAULT_VAT_RATE,
        internalNotes: '',
        title: '',
        customerNote,
        version: 1,
        acknowledgedWarnings: [],
        createdById: actor.id,
        issuerName: `${actor.firstName} ${actor.lastName}`.trim(),
        updatedById: actor.id,
        approvedById: null,
        approvedAt: null,
      },
      transaction,
    );
    await this.links.replacePrimary(id, input.projectId, transaction);
    return id;
  }
  async createEngineeringEstimateDraft(
    input: CreateQuotationDto & {
      lines: IEstimateLine[];
      customerNote?: string;
    },
    actor: IAuthorizedUser,
    transaction: Transaction,
  ): Promise<string> {
    const id = await this.createDraft(
      input,
      actor,
      transaction,
      input.customerNote,
    );
    await this.writeEngineeringEstimateLines(
      id,
      input.lines,
      actor.id,
      null,
      transaction,
    );
    return id;
  }

  async applyArchitectAnalysis(
    input: {
      id: string;
      projectId: string;
      actorId: string;
      expectedVersion: number;
      lines: IEstimateLine[];
      buildingPrototype?: boolean;
    },
    transaction: Transaction,
  ): Promise<number | null> {
    const project = await this.projects.quotationContext(
      input.projectId,
      transaction,
    );
    if (
      !isAutomaticQuotationProject(project) ||
      (input.buildingPrototype !== undefined &&
        input.buildingPrototype !==
          Boolean(project.projectType?.canHaveApartments))
    )
      return null;
    await this.transactions.lockKey(
      `engineering-estimate:${input.id}`,
      transaction,
    );
    if (await this.repository.hasProtectedEstimate(input.id, transaction))
      return null;
    const draft = await this.repository.findById(input.id, transaction);
    if (
      !draft ||
      draft.status !== QUOTATION_STATUS.DRAFT ||
      draft.version !== input.expectedVersion
    )
      return null;
    const primary = await this.links.primaryProject(input.id, transaction);
    if (primary?.id !== input.projectId) return null;
    if (project.customerId !== draft.customerId) return null;
    const sections = await this.sections.list([input.id], transaction);
    if (input.expectedVersion === 1 && sections.length) return null;
    if (!input.lines.length) return input.expectedVersion;
    if (sections.length)
      await this.items.remove(
        sections.map((section) => section.id),
        transaction,
      );
    await this.sections.remove([input.id], transaction);
    const version = draft.version + 1;
    await this.writeEngineeringEstimateLines(
      input.id,
      input.lines,
      input.actorId,
      version,
      transaction,
    );
    return version;
  }

  /** Replaces the lines of a draft that a BOQ estimate produced; null when the draft is gone or no longer a draft. */
  async replaceDraftLines(
    id: string,
    lines: IEstimateLine[],
    actorId: string,
    transaction: Transaction,
  ): Promise<number | null> {
    await this.transactions.lockKey(`quotation-lines:${id}`, transaction);
    const draft = await this.repository.findById(id, transaction);
    if (!draft || draft.status !== QUOTATION_STATUS.DRAFT) return null;
    const sections = await this.sections.list([id], transaction);
    if (sections.length)
      await this.items.remove(
        sections.map((section) => section.id),
        transaction,
      );
    await this.sections.remove([id], transaction);
    const version = draft.version + 1;
    await this.writeEngineeringEstimateLines(
      id,
      lines,
      actorId,
      version,
      transaction,
    );
    return version;
  }

  private async writeEngineeringEstimateLines(
    id: string,
    lines: IEstimateLine[],
    actorId: string,
    version: number | null,
    transaction: Transaction,
  ): Promise<void> {
    const catalogueIds = lines.flatMap((line): string[] =>
      line.catalogueItemId ? [line.catalogueItemId] : [],
    );
    const catalogue = await this.catalogue.getByIds(catalogueIds, transaction);
    const byId = new Map(catalogue.map((item) => [item.id, item]));
    const priced = lines.map((line) => {
      const item = line.catalogueItemId ? byId.get(line.catalogueItemId) : null;
      const quantity = new Decimal(line.quantity);
      if (
        !item ||
        item.status !== CATALOGUE_STATUS.ACTIVE ||
        line.unitPrice === null ||
        !quantity.gt(0)
      ) {
        throw new ConflictException('פריט מכתב הכמויות אינו זמין בהצעת המחיר');
      }

      const section = architectQuoteSection(line.areaId, item);
      return { line, item, ...section, unitPrice: line.unitPrice };
    });
    const groups = new Map<string, typeof priced>();
    for (const entry of priced) {
      const { key } = entry;
      const group = groups.get(key) ?? [];
      group.push(entry);
      groups.set(key, group);
    }

    const sectionTooLarge = [...groups.values()].some(
      (group): boolean => group.length > MAX_ITEMS_PER_SECTION,
    );
    if (groups.size > MAX_SECTIONS || sectionTooLarge) {
      throw new BadRequestException(
        'כתב הכמויות גדול מדי להעברה להצעת מחיר אחת',
      );
    }

    const sections = [...groups.values()].flatMap((entries, displayOrder) => {
      const first = entries[0];
      return first
        ? [
            {
              id: randomUUID(),
              title: first.line.areaName.slice(0, 200),
              brand: first.brand,
              systemType: first.systemType,
              displayOrder,
              quotationId: id,
              entries,
            },
          ]
        : [];
    });
    await this.sections.insert(
      sections.map(({ entries, ...section }) => {
        void entries;
        return section;
      }),
      transaction,
    );
    const snapshots = sections.flatMap(({ id: sectionId, entries }) =>
      entries.map(({ line, item, unitPrice }, displayOrder) => ({
        ...quotationItemSnapshot({
          item: {
            id: randomUUID(),
            parentItemId: null,
            catalogueItemId: item.id,
            description: line.description,
            quotedPrice: unitPrice,
            quantity: line.quantity,
            location: '',
            circuit: null,
            requestedCapacityBtu: null,
          },
          catalogue: item,
          previous: null,
          sectionId,
          displayOrder,
        }),
        sku: line.sku,
        unit: line.unit,
      })),
    );
    await this.items.insert(snapshots, transaction);
    const brands = [
      ...new Set(
        sections.flatMap(({ brand }): string[] => (brand ? [brand] : [])),
      ),
    ];
    await this.repository.update(
      id,
      {
        brand: brands[0] ?? '',
        brands,
        ...(version !== null && { version, updatedById: actorId }),
      },
      transaction,
    );
  }

  async taskQuotations(
    taskId: string,
    actor: IAuthorizedUser,
  ): Promise<ITaskQuotationContextResponse> {
    return this.taskLinks.read(taskId, actor);
  }
  async createForTask(
    taskId: string,
    actor: IAuthorizedUser,
  ): Promise<ITaskQuotationResult> {
    assertPermissions(
      actor,
      PERMISSIONS.TASKS_READ,
      PERMISSIONS.QUOTATIONS_READ,
    );
    return this.transactions.run(async (transaction) => {
      const context = await this.taskLinks.context(taskId, transaction);
      const existing = (await this.taskLinks.list(taskId, transaction))[0];
      if (existing) {
        await this.taskLinks.attachPrimary(taskId, existing.id, transaction);
        return { quotationId: existing.id, created: false };
      }
      this.taskLinks.assertAvailable(context);
      this.taskLinks.assertContextPermissions(context, actor);
      assertPermissions(actor, PERMISSIONS.QUOTATIONS_CREATE);
      const quotationId = await this.createDraft(
        { customerId: context.customerId, projectId: context.projectId },
        actor,
        transaction,
      );
      await this.taskLinks.attachPrimary(taskId, quotationId, transaction);
      return { quotationId, created: true };
    });
  }
  /** Opens an execution order from an approved quote (prototype qOrder): a copy of the document, the quote moves to cancelled "עבר להזמנה", and the order's tasks open. */
  async openOrder(
    sourceId: string,
    input: OpenOrderDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    const id = randomUUID();
    await this.transactions.run(async (transaction) => {
      const source = await this.document(sourceId, transaction);
      this.assertVersion(source, input.version);
      if (source.kind === QUOTATION_KIND.ORDER) {
        throw new ConflictException('המסמך כבר הזמנה');
      }
      if (source.status !== QUOTATION_STATUS.APPROVED) {
        throw new ConflictException('אפשר לפתוח הזמנה רק מהצעה מאושרת');
      }
      await this.createOrderCopy(id, source, actor, transaction);
      await this.cancelQuotation({
        quotation: source,
        actorId: actor.id,
        actorName: quotationActorName(actor),
        reason: ORDER_CANCEL_REASON,
        kind: QUOTATION_CANCELLATION_KIND.MOVED_TO_ORDER,
        cancelledAt: new Date().toISOString(),
        transaction,
      });
      await this.auditLifecycle({
        current: source,
        actor,
        toStatus: QUOTATION_STATUS.CANCELLED,
        action: QUOTATION_LIFECYCLE_ACTION.CANCEL,
        transaction,
        reason: ORDER_CANCEL_REASON,
      });
      await this.publishOrder(id, source, actor, transaction);
      await this.orderTasks.open(
        {
          number: source.number,
          total: quotationView(source).totals.total,
          projectId: source.projectId,
          customerId: source.customerId,
          saleType: source.saleType ?? null,
        },
        actor,
        transaction,
      );
    });

    return this.getById(id);
  }
  /** The order starts approved at version 1: record that in its history and queue its PDF for the project's order folder. */
  private async publishOrder(
    id: string,
    source: IQuotationDocument,
    actor: IAuthorizedUser,
    transaction: Transaction,
  ): Promise<void> {
    const eventId = randomUUID();
    await this.repository.appendLifecycleEvent(
      {
        id: eventId,
        quotationId: id,
        action: QUOTATION_LIFECYCLE_ACTION.APPROVE,
        fromStatus: QUOTATION_STATUS.APPROVED,
        toStatus: QUOTATION_STATUS.APPROVED,
        actorId: actor.id,
        actorName: quotationActorName(actor),
        occurredAt: new Date().toISOString(),
        quotationVersion: 1,
        reason: ORDER_CANCEL_REASON,
        evidence: {
          approvedAt: source.approvedAt,
          approvedById: source.approvedById,
          acknowledgedWarnings: source.acknowledgedWarnings,
          ruleConfiguration: source.ruleConfiguration,
          paymentTerms: source.paymentTerms,
          paymentTermsNote: source.paymentTermsNote,
          paymentSchedule: source.paymentSchedule,
          rejectionHistory: [],
          cancellationHistory: [],
        },
      },
      transaction,
    );
    await this.publications.lifecycle({
      eventId,
      permission: PERMISSIONS.QUOTATIONS_UPDATE,
      actorId: actor.id,
      transaction,
      document: await this.document(id, transaction),
    });
  }
  private async createOrderCopy(
    id: string,
    source: IQuotationDocument,
    actor: IAuthorizedUser,
    transaction: Transaction,
  ): Promise<void> {
    const date = new Date().toISOString().slice(0, 10);
    const prefix = date.slice(2, 7).replace('-', '');
    await this.transactions.lockKey(`quotation-number:${prefix}`, transaction);
    const now = new Date();
    await this.repository.create(
      {
        ...source,
        id,
        number: await this.repository.nextNumber(prefix, transaction),
        kind: QUOTATION_KIND.ORDER,
        fromQuotationId: source.id,
        orderedAt: now,
        billingNotifiedAt: now,
        billingSeenBy: null,
        billingSeenAt: null,
        status: QUOTATION_STATUS.APPROVED,
        cancelledFromStatus: null,
        cancellationHistory: [],
        rejectionHistory: [],
        date,
        version: 1,
        createdById: actor.id,
        updatedById: actor.id,
      },
      transaction,
    );
    const sectionIds = new Map(
      source.sections.map((section) => [section.id, randomUUID()]),
    );
    const lineIds = new Map(
      source.sections.flatMap((section) =>
        section.items.map((item) => [item.id, randomUUID()] as const),
      ),
    );
    await this.sections.insert(
      source.sections.map((section) => ({
        id: sectionIds.get(section.id)!,
        quotationId: id,
        title: section.title,
        brand: section.brand,
        floorId: section.floorId,
        floorName: section.floorName,
        systemType: section.systemType,
        displayOrder: section.displayOrder,
      })),
      transaction,
    );
    await this.items.insert(
      source.sections.flatMap((section) =>
        section.items.map((item) => ({
          ...item,
          id: lineIds.get(item.id)!,
          sectionId: sectionIds.get(section.id)!,
          parentItemId: item.parentItemId
            ? (lineIds.get(item.parentItemId) ?? null)
            : null,
        })),
      ),
      transaction,
    );
    if (source.projectId) {
      await this.links.replacePrimary(id, source.projectId, transaction);
    }
    const apartmentLinks = await this.links.apartmentLinks(
      [source.id],
      transaction,
    );
    await this.links.replaceApartmentLinks(
      id,
      (apartmentLinks.get(source.id) ?? []).map((link) => link.apartmentId),
      transaction,
    );
  }
  async clone(
    sourceId: string,
    input: CloneQuotationDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    const id = randomUUID();
    await this.transactions.run(async (transaction) => {
      const source = await this.document(sourceId, transaction);
      await this.cloneInTransaction({ id, source, input, actor, transaction });
    });
    return this.getById(id);
  }
  async cloneRecommended(
    sourceId: string,
    input: RecommendedCloneQuotationDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    assertPermissions(
      actor,
      PERMISSIONS.QUOTATIONS_READ,
      PERMISSIONS.QUOTATIONS_CREATE,
      PERMISSIONS.PROJECTS_READ,
    );
    const payloadHash = createHash('sha256')
      .update(
        JSON.stringify([
          sourceId.toLowerCase(),
          input.sourceVersion,
          input.targetBrand,
        ]),
      )
      .digest('hex');
    const command = {
      actorId: actor.id,
      idempotencyKey: input.idempotencyKey.toLowerCase(),
      payloadHash,
    };
    const id = await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        `quotation-clone:${actor.id}:${command.idempotencyKey}`,
        transaction,
      );
      const saved = await this.repository.findCloneCommand(
        command,
        transaction,
      );
      if (saved && saved.payloadHash !== payloadHash) {
        throw new ConflictException(
          getHttpErrorPayload(
            HTTP_ERROR_CODES.QUOTATION_CLONE_COMMAND_CONFLICT,
          ),
        );
      }
      if (saved) {
        await this.requireQuotation(saved.quotationId, transaction);
        return saved.quotationId;
      }
      const source = await this.document(sourceId, transaction);
      await this.assertCloneContext(source, transaction);
      if (source.version !== input.sourceVersion) {
        throw new ConflictException(
          getHttpErrorPayload(HTTP_ERROR_CODES.QUOTATION_CLONE_SOURCE_CHANGED),
        );
      }
      this.cloneTargetBrand(source, input);
      const mappings = await this.recommendedMappings(
        source,
        input.targetBrand,
        actor.id,
        transaction,
      );
      const quotationId = randomUUID();
      try {
        await this.cloneInTransaction({
          id: quotationId,
          source,
          input: { ...input, mappings },
          actor,
          transaction,
        });
      } catch (error) {
        if (!(error instanceof BadRequestException)) {
          throw error;
        }
        throw new BadRequestException({
          ...getHttpErrorPayload(
            HTTP_ERROR_CODES.QUOTATION_CLONE_MAPPING_FAILED,
          ),
          safeResponse: {
            issues: source.sections.flatMap((section) =>
              section.items.map((item) => ({
                sku: item.sku,
                description: item.description,
                reason: error.message,
              })),
            ),
          },
        });
      }
      await this.repository.insertCloneCommand(
        { ...command, quotationId },
        transaction,
      );
      return quotationId;
    });
    return this.getForActor(id, actor);
  }
  private async assertCloneContext(
    source: IQuotationDocument,
    transaction: Transaction,
  ): Promise<void> {
    await this.customers.getById(source.customerId, transaction);
    await this.validateProject(
      source.customerId,
      source.projectId,
      transaction,
      true,
    );
    await this.taskLinks.assertQuotationContext(
      source.id,
      source.customerId,
      source.projectId,
      transaction,
    );
  }
  private cloneTargetBrand(
    source: IQuotationDocument,
    input: Pick<CloneQuotationDto, 'targetBrand'>,
  ): string {
    const brands = [
      ...new Set(
        source.sections
          .map((section) => section.brand)
          .filter((brand): brand is string => Boolean(brand)),
      ),
    ];
    const hasSingleBrand =
      source.brands.length === 1 &&
      brands.length === 1 &&
      brands[0] === source.brands[0];
    if (!hasSingleBrand) {
      throw new BadRequestException(
        'ניתן לשכפל לחברה אחרת רק הצעה עם חברת מיזוג אחת',
      );
    }
    const targetBrand = input.targetBrand.trim();
    const isSupportedTarget = QUOTATION_BRANDS.some(
      (brand) => brand === targetBrand,
    );
    const isExactTarget = targetBrand === input.targetBrand;
    const isDifferentTarget = targetBrand !== brands[0];
    if (!isSupportedTarget || !isExactTarget || !isDifferentTarget) {
      throw new BadRequestException('יש לבחור חברת מיזוג אחרת');
    }
    return targetBrand;
  }
  private async recommendedMappings(
    source: IQuotationDocument,
    targetBrand: string,
    userId: string,
    transaction: Transaction,
  ): Promise<CloneQuotationDto['mappings']> {
    const catalogue = await this.catalogue.getByIds(
      source.sections.flatMap((section) =>
        section.items.map((item) => item.catalogueItemId),
      ),
      transaction,
    );
    const sourceById = new Map(catalogue.map((item) => [item.id, item]));
    const mappings: CloneQuotationDto['mappings'] = [];
    const issues: IQuotationCloneIssue[] = [];
    for (const section of source.sections) {
      for (const item of section.items) {
        const original = sourceById.get(item.catalogueItemId);
        if (!original) {
          issues.push({
            sku: item.sku,
            description: item.description,
            reason: 'פריט המקור חסר בקטלוג; יש לעדכן את הצעת המקור',
          });
          continue;
        }
        if (original.brand === '') {
          continue;
        }
        const capacityBtu = item.capacityBtu ?? 0;
        const hasPositiveCapacity = capacityBtu > 0;
        const [target] = await this.catalogue.recommended(
          {
            brand: targetBrand,
            equipmentRole: item.equipmentRole,
            systemType: section.systemType,
            ...(item.equipmentType
              ? { equipmentType: item.equipmentType }
              : {}),
            ...(hasPositiveCapacity ? { capacityBtu } : {}),
          },
          userId,
          transaction,
        );
        if (!target) {
          issues.push({
            sku: item.sku,
            description: item.description,
            reason: 'לא נמצא פריט פעיל תואם בחברה שנבחרה',
          });
          continue;
        }
        mappings.push({
          sourceLineId: item.id,
          targetCatalogueItemId: target.id,
        });
      }
    }
    if (issues.length > 0) {
      throw new BadRequestException({
        ...getHttpErrorPayload(HTTP_ERROR_CODES.QUOTATION_CLONE_MAPPING_FAILED),
        safeResponse: { issues },
      });
    }
    return mappings;
  }
  private async cloneInTransaction(
    request: IQuotationCloneTransactionRequest,
  ): Promise<void> {
    const { id, source, input, actor, transaction } = request;
    const projectId = await this.validateProject(
      source.customerId,
      source.projectId,
      transaction,
      true,
    );
    const sourceId = source.id;
    this.assertVersion(source, input.sourceVersion);
    const targetBrand = this.cloneTargetBrand(source, input);
    const sourceCatalogue = await this.catalogue.getByIds(
      source.sections.flatMap((section) =>
        section.items.map((item) => item.catalogueItemId),
      ),
      transaction,
    );
    const sourceById = new Map(sourceCatalogue.map((item) => [item.id, item]));
    const replaceable = source.sections.flatMap((section) =>
      section.items.filter(
        (item) =>
          section.brand !== null &&
          sourceById.get(item.catalogueItemId)?.brand !== '',
      ),
    );
    const mapping = new Map(
      input.mappings.map((row) => [
        row.sourceLineId,
        row.targetCatalogueItemId,
      ]),
    );
    if (
      mapping.size !== replaceable.length ||
      input.mappings.length !== replaceable.length ||
      replaceable.some((item) => !mapping.has(item.id))
    ) {
      throw new BadRequestException('יש לבחור פריט חלופי לכל שורת חברה');
    }
    const targets = await this.catalogue.getByIds(
      [...mapping.values()],
      transaction,
    );
    const targetById = new Map(targets.map((item) => [item.id, item]));
    const sectionIds = new Map(
      source.sections.map((section) => [section.id, randomUUID()]),
    );
    const lineIds = new Map(
      source.sections.flatMap((section) =>
        section.items.map((item) => [item.id, randomUUID()] as const),
      ),
    );
    const snapshots: IQuotationItem[] = [];
    for (const section of source.sections) {
      for (const item of section.items) {
        const sourceItem = sourceById.get(item.catalogueItemId);
        const mappedId = mapping.get(item.id);
        if (
          (section.brand === null && sourceItem && sourceItem.brand !== '') ||
          (section.brand !== null &&
            sourceItem &&
            sourceItem.brand !== '' &&
            sourceItem.brand !== source.brands[0])
        ) {
          throw new BadRequestException(
            'הצעת המקור כוללת פריט בחברת מיזוג לא תואמת',
          );
        }
        const sectionId = sectionIds.get(section.id)!;
        const parentItemId = item.parentItemId
          ? (lineIds.get(item.parentItemId) ?? null)
          : null;
        if (!mappedId) {
          snapshots.push({
            ...item,
            id: lineIds.get(item.id)!,
            sectionId,
            parentItemId,
            createdAt: new Date(),
            updatedAt: new Date(),
            deletedAt: null,
          });
          continue;
        }
        const target = targetById.get(mappedId);
        if (
          !target ||
          target.status !== CATALOGUE_STATUS.ACTIVE ||
          target.brand !== targetBrand ||
          target.equipmentRole !== item.equipmentRole ||
          !isCompatible(target, section.systemType) ||
          (item.capacityBtu !== null &&
            item.capacityBtu > 0 &&
            (!target.capacityBtu || target.capacityBtu <= 0)) ||
          (item.equipmentType !== null &&
            !target.equipmentTypes.includes(item.equipmentType))
        ) {
          throw new BadRequestException(
            `הפריט החלופי לשורה ${item.sku} אינו תואם או אינו זמין`,
          );
        }
        const snapshot = quotationItemSnapshot({
          item: {
            ...item,
            id: lineIds.get(item.id)!,
            parentItemId,
            catalogueItemId: target.id,
            description: target.description,
            quotedPrice: target.price,
          },
          catalogue: target,
          previous: null,
          sectionId,
          displayOrder: item.displayOrder,
        });
        snapshots.push({
          ...snapshot,
          equipmentType: item.equipmentType ?? snapshot.equipmentType,
        });
      }
    }
    validateQuotationAccessories(snapshots);

    const configuration = await this.rules.configuration(transaction);
    const date = new Date().toISOString().slice(0, 10);
    const prefix = date.slice(2, 7).replace('-', '');
    await this.transactions.lockKey(`quotation-number:${prefix}`, transaction);
    await this.repository.create(
      {
        id,
        ruleConfiguration: configuration.rules,
        number: await this.repository.nextNumber(prefix, transaction),
        customerId: source.customerId,
        salesAgentId: source.salesAgentId,
        status: QUOTATION_STATUS.DRAFT,
        cancelledFromStatus: null,
        cancellationHistory: [],
        rejectionHistory: [],
        date,
        brand: targetBrand,
        brands: [targetBrand],
        warningScopeVersion: WARNING_SCOPE_VERSION.PER_SYSTEM,
        paymentTerms: source.paymentTerms,
        paymentTermsNote: source.paymentTermsNote,
        paymentSchedule: source.paymentSchedule,
        discountPercent: '0',
        developerPercent: source.developerPercent ?? '0',
        targetPretaxAmount: null,
        vatRate: source.vatRate,
        apartmentOfferType: source.apartmentOfferType ?? null,
        saleType: source.saleType ?? null,
        internalNotes: source.internalNotes,
        customerNote: source.customerNote,
        title: source.title,
        version: 1,
        acknowledgedWarnings: [],
        createdById: actor.id,
        issuerName: `${actor.firstName} ${actor.lastName}`.trim(),
        updatedById: actor.id,
        approvedById: null,
        approvedAt: null,
      },
      transaction,
    );
    await this.sections.insert(
      source.sections.map((section) => ({
        id: sectionIds.get(section.id)!,
        quotationId: id,
        title: section.title,
        brand: section.brand === null ? null : targetBrand,
        floorId: section.floorId,
        floorName: section.floorName,
        systemType: section.systemType,
        displayOrder: section.displayOrder,
      })),
      transaction,
    );
    await this.items.insert(
      snapshots.map(({ createdAt, updatedAt, deletedAt, ...item }) => {
        void createdAt;
        void updatedAt;
        void deletedAt;
        return item;
      }),
      transaction,
    );
    await this.links.replacePrimary(id, projectId, transaction);
    await this.taskLinks.copy(sourceId, id, transaction);
    const apartmentLinks = await this.links.apartmentLinks(
      [sourceId],
      transaction,
    );
    await this.links.replaceApartmentLinks(
      id,
      (apartmentLinks.get(sourceId) ?? []).map((link) => link.apartmentId),
      transaction,
    );
  }
  async delete(
    id: string,
    input: DeleteQuotationDto,
    userId: string,
  ): Promise<void> {
    await this.transactions.run(async (transaction) => {
      const current = await this.document(id, transaction);
      this.assertVersion(current, input.version);
      await this.publications.deleted(id, transaction);
      await this.repository.update(
        id,
        {
          deletedAt: new Date(),
          updatedById: userId,
          version: current.version + 1,
        },
        transaction,
      );
    });
  }
  async save(
    id: string,
    input: SaveQuotationDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    await this.customers.getById(input.customerId);
    await this.transactions.run(async (transaction): Promise<void> => {
      const current = await this.document(id, transaction);
      this.assertVersion(current, input.version);
      if (await this.repository.projectIsDone(id, transaction)) {
        throw new ConflictException(
          'הפרויקט הסתיים – אי אפשר לשנות את ההצעה או ההזמנה',
        );
      }
      if (current.archivedAt) {
        throw new ConflictException(
          'ההצעה בארכיון – יש להחזיר אותה לפעילות לפני שינוי',
        );
      }
      if (
        current.status === QUOTATION_STATUS.APPROVED ||
        current.status === QUOTATION_STATUS.CANCELLED
      ) {
        throw new ConflictException('יש לפתוח את ההצעה לעריכה לפני שינוי');
      }
      const salesAgentId =
        'salesAgentId' in input
          ? (input.salesAgentId ?? null)
          : current.salesAgentId;

      if (salesAgentId !== current.salesAgentId) {
        await this.validateSalesAgent(salesAgentId, actor, transaction);
      }

      await this.assertSharingKeepsContext(current, input, transaction);
      await this.taskLinks.assertQuotationContext(
        id,
        input.customerId,
        input.projectId,
        transaction,
      );
      await this.validateProject(
        input.customerId,
        input.projectId,
        transaction,
        current.projectId !== input.projectId,
      );
      if (!input.brands && current.brands.length > 1) {
        throw new ConflictException(
          'יש לרענן את העורך כדי לשמור הצעה עם מספר חברות',
        );
      }
      if (new Decimal(input.discountPercent).gt(100)) {
        throw new BadRequestException('אחוז ההנחה חייב להיות עד100');
      }
      const configuration = await this.rules.configuration(transaction);
      const { brands, sections } = resolveQuotationBrandGroups(
        input,
        current.sections,
      );
      const snapshots = await this.selection.snapshots({
        current,
        input: { ...input, brands, sections },
        userId: actor.id,
        transaction,
      });

      const oldIds = current.sections.map((section) => section.id);
      await this.items.remove(oldIds, transaction);
      await this.sections.remove([id], transaction);
      await this.sections.insert(
        sections.map((section, displayOrder) => ({
          id: section.id,
          quotationId: id,
          title: section.title,
          brand: section.brand,
          floorId: section.floorId,
          floorName: section.floorName,
          systemType: section.systemType,
          displayOrder,
        })),
        transaction,
      );
      await this.items.insert(snapshots, transaction);
      const { sections: ignored, version, projectId, ...attributes } = input;
      void ignored;
      const requestedOfferType =
        'apartmentOfferType' in input
          ? (input.apartmentOfferType ?? null)
          : (current.apartmentOfferType ?? null);
      const apartmentOfferType =
        projectId === current.projectId ? requestedOfferType : null;
      if (
        projectId &&
        apartmentOfferType &&
        apartmentOfferType !== current.apartmentOfferType
      ) {
        const project = await this.projects.quotationSnapshot(
          projectId,
          transaction,
        );
        if (!project.parentProjectId) {
          throw new BadRequestException(
            'סוג ההצעה זמין רק להצעה המשויכת לדירה',
          );
        }
      }
      await this.repository.update(
        id,
        {
          ...attributes,
          apartmentOfferType,
          brands,
          warningScopeVersion: WARNING_SCOPE_VERSION.PER_SYSTEM,
          ruleConfiguration: configuration.rules,
          version: version + 1,
          status: QUOTATION_STATUS.DRAFT,
          remindAt: null,
          salesAgentId,
          acknowledgedWarnings: [],
          approvedAt: null,
          approvedById: null,
          updatedById: actor.id,
        },
        transaction,
      );
      if (projectId !== current.projectId) {
        await this.links.replacePrimary(id, projectId, transaction);
      }
      if (current.status === QUOTATION_STATUS.REVIEW) {
        await this.auditLifecycle({
          current,
          actor,
          toStatus: QUOTATION_STATUS.DRAFT,
          action: QUOTATION_LIFECYCLE_ACTION.RETURN,
          permission: PERMISSIONS.QUOTATIONS_UPDATE,
          transaction,
        });
      }
    });
    return this.getById(id);
  }
  async updateSalesAgent(
    id: string,
    input: UpdateSalesAgentDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    await this.transactions.run(async (transaction) => {
      const current = await this.linkedDocument(id, transaction);
      this.assertVersion(current, input.version);
      if (current.status === QUOTATION_STATUS.APPROVED) {
        throw new ConflictException('יש להחזיר את ההצעה לעריכה כדי לעדכן סוכן');
      }
      if (current.status === QUOTATION_STATUS.CANCELLED) {
        throw new ConflictException('לא ניתן לעדכן הצעת מחיר מבוטלת');
      }
      if (input.salesAgentId !== current.salesAgentId) {
        await this.validateSalesAgent(input.salesAgentId, actor, transaction);
      }

      await this.repository.update(
        id,
        {
          salesAgentId: input.salesAgentId,
          updatedById: actor.id,
          version: current.version + 1,
        },
        transaction,
      );
    });

    return this.getById(id);
  }
  async submitForReview(
    id: string,
    input: QuotationVersionDto,
    actor: IAuthorizedUser,
  ) {
    assertPermissions(actor, PERMISSIONS.QUOTATIONS_UPDATE);
    return this.applyReviewTransition(
      id,
      { ...input, status: QUOTATION_STATUS.REVIEW },
      actor,
      PERMISSIONS.QUOTATIONS_UPDATE,
    );
  }
  async transition(
    id: string,
    input: QuotationTransitionDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    assertPermissions(actor, PERMISSIONS.QUOTATIONS_APPROVE);
    return this.applyReviewTransition(
      id,
      input,
      actor,
      PERMISSIONS.QUOTATIONS_APPROVE,
    );
  }
  private async applyReviewTransition(
    id: string,
    input: QuotationTransitionDto,
    actor: IAuthorizedUser,
    permission:
      | typeof PERMISSIONS.QUOTATIONS_UPDATE
      | typeof PERMISSIONS.QUOTATIONS_APPROVE,
  ): Promise<IQuotationDetailView> {
    await this.transactions.run(async (transaction): Promise<void> => {
      const current = await this.linkedDocument(id, transaction);
      this.assertVersion(current, input.version);
      const allowed: Record<TQuotationStatus, TQuotationStatus[]> = {
        [QUOTATION_STATUS.DRAFT]: [QUOTATION_STATUS.REVIEW],
        [QUOTATION_STATUS.REVIEW]: [
          QUOTATION_STATUS.APPROVED,
          QUOTATION_STATUS.DRAFT,
        ],
        [QUOTATION_STATUS.APPROVED]: [QUOTATION_STATUS.DRAFT],
        [QUOTATION_STATUS.CANCELLED]: [],
      };
      if (!allowed[current.status].includes(input.status)) {
        throw new ConflictException('מעבר הסטטוס אינו תקין');
      }
      if (
        current.status === QUOTATION_STATUS.DRAFT &&
        current.rejectionHistory.at(-1)?.resubmittedAt === null &&
        input.status === QUOTATION_STATUS.REVIEW
      ) {
        throw new ConflictException(
          'יש לשלוח הצעה שהוחזרה לתיקון דרך פעולת שליחה לבדיקה',
        );
      }

      if (
        input.status === QUOTATION_STATUS.REVIEW &&
        (await this.repository.architectAnalysisBlocksReview(
          id,
          current.version,
          transaction,
        ))
      ) {
        throw new ConflictException(
          'יש להמתין לסיום קריאת התוכניות או להשלים את חומר האדריכל בתיקיית התיק',
        );
      }

      const returning = input.status === QUOTATION_STATUS.DRAFT;
      const reviewReturn =
        returning && current.status === QUOTATION_STATUS.REVIEW;
      if (reviewReturn) {
        this.assertReviewReturnActor(actor);
      }
      const transitionActions: Record<
        TQuotationStatus,
        QuotationLifecycleActionType
      > = {
        [QUOTATION_STATUS.DRAFT]: QUOTATION_LIFECYCLE_ACTION.RETURN,
        [QUOTATION_STATUS.REVIEW]: QUOTATION_LIFECYCLE_ACTION.SUBMIT,
        [QUOTATION_STATUS.APPROVED]: QUOTATION_LIFECYCLE_ACTION.APPROVE,
        [QUOTATION_STATUS.CANCELLED]: QUOTATION_LIFECYCLE_ACTION.CANCEL,
      };
      const action = transitionActions[input.status];
      const configuration = await this.rules.configuration(transaction);
      const checked = {
        ...(await this.currentCatalogueState(current, transaction)),
        ruleConfiguration: configuration.rules,
        acknowledgedWarnings:
          configuration.fingerprint === current.ruleConfigFingerprint
            ? current.acknowledgedWarnings
            : [],
      };
      if (
        input.status === QUOTATION_STATUS.REVIEW &&
        !current.sections.some((section): number => section.items.length)
      ) {
        throw new BadRequestException('יש להוסיף פריטים לפני בדיקה');
      }

      if (input.status === QUOTATION_STATUS.APPROVED) {
        const paymentIssues = quotationPaymentIssues(checked);
        const paymentError = [
          ...paymentIssues.terms,
          ...paymentIssues.schedule,
        ][0];
        if (paymentError) {
          throw new BadRequestException(paymentError);
        }
      }
      if (
        input.status === QUOTATION_STATUS.APPROVED &&
        quotationWarnings(checked).some(
          (warning): boolean => !warning.acknowledged,
        )
      ) {
        throw new ConflictException('יש לטפל בכל ההתראות או לאשר אותן');
      }
      const approved = input.status === QUOTATION_STATUS.APPROVED;
      if (approved) {
        await this.items.persistCatalogueStatuses(
          checked.sections.flatMap(
            (section): IQuotationItem[] => section.items,
          ),
          transaction,
        );
      }

      await this.repository.update(
        id,
        {
          status: input.status,
          ruleConfiguration: configuration.rules,
          acknowledgedWarnings: returning ? [] : checked.acknowledgedWarnings,
          version: current.version + 1,
          updatedById: actor.id,
          approvedById: approved ? actor.id : null,
          approvedAt: approved ? new Date() : null,
          cancelledFromStatus: null,
        },
        transaction,
      );
      await this.auditLifecycle({
        current,
        actor,
        toStatus: input.status,
        action,
        permission,
        transaction,
      });
    });
    return this.getById(id);
  }
  async reject(
    id: string,
    input: RejectQuotationDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    assertPermissions(actor, PERMISSIONS.QUOTATIONS_APPROVE);
    this.assertReviewReturnActor(actor);
    const reason = input.reason.trim();
    if (!reason || reason.length > MAX_QUOTATION_CANCELLATION_REASON_LENGTH) {
      throw new BadRequestException('יש להזין סיבת דחייה');
    }
    await this.transactions.run(async (transaction): Promise<void> => {
      const current = await this.linkedDocument(id, transaction);
      this.assertVersion(current, input.version);
      if (current.status !== QUOTATION_STATUS.REVIEW) {
        throw new ConflictException('ניתן להחזיר לתיקון רק הצעה בבדיקה');
      }

      await this.repository.update(
        id,
        {
          status: QUOTATION_STATUS.DRAFT,
          approvedAt: null,
          approvedById: null,
          acknowledgedWarnings: [],
          version: current.version + 1,
          updatedById: actor.id,
          rejectionHistory: [
            ...current.rejectionHistory,
            {
              reason,
              rejectedAt: new Date().toISOString(),
              rejectedById: actor.id,
              rejectedByName: quotationActorName(actor),
              resubmittedAt: null,
              resubmittedById: null,
            },
          ],
        },
        transaction,
      );
      await this.auditLifecycle({
        current,
        actor,
        toStatus: QUOTATION_STATUS.DRAFT,
        action: QUOTATION_LIFECYCLE_ACTION.REJECT,
        transaction,
        reason,
      });
    });
    return this.getById(id);
  }
  async resubmit(
    id: string,
    input: QuotationVersionDto,
    actor: IAuthorizedUser,
  ): Promise<IQuotationDetailView> {
    await this.transactions.run(async (transaction): Promise<void> => {
      const current = await this.linkedDocument(id, transaction);
      this.assertVersion(current, input.version);
      const latest = current.rejectionHistory.at(-1);
      if (
        current.status !== QUOTATION_STATUS.DRAFT ||
        !latest ||
        latest.resubmittedAt !== null
      ) {
        throw new ConflictException('ההצעה אינה ממתינה לשליחה מחדש');
      }
      if (!current.sections.some((section): number => section.items.length)) {
        throw new BadRequestException('יש להוסיף פריטים לפני בדיקה');
      }

      await this.repository.update(
        id,
        {
          status: QUOTATION_STATUS.REVIEW,
          version: current.version + 1,
          updatedById: actor.id,
          rejectionHistory: [
            ...current.rejectionHistory.slice(0, -1),
            {
              ...latest,
              resubmittedAt: new Date().toISOString(),
              resubmittedById: actor.id,
            },
          ],
        },
        transaction,
      );
      await this.auditLifecycle({
        current,
        actor,
        toStatus: QUOTATION_STATUS.REVIEW,
        action: QUOTATION_LIFECYCLE_ACTION.RESUBMIT,
        transaction,
      });
    });
    return this.getById(id);
  }
  async cancel(
    id: string,
    input: CancelQuotationDto,
    user: IUser,
  ): Promise<IQuotationDetailView> {
    this.assertCancellationManager(user);
    const reason = input.reason?.trim();
    if (!reason || reason.length > MAX_QUOTATION_CANCELLATION_REASON_LENGTH) {
      throw new BadRequestException(
        `יש להזין סיבת ביטול עד ${MAX_QUOTATION_CANCELLATION_REASON_LENGTH} תווים`,
      );
    }
    await this.transactions.run(async (transaction): Promise<void> => {
      const current = await this.linkedDocument(id, transaction);
      this.assertVersion(current, input.version);

      if (current.status === QUOTATION_STATUS.CANCELLED) {
        throw new ConflictException('הצעת המחיר כבר מבוטלת');
      }

      await this.cancelQuotation({
        quotation: current,
        actorId: user.id,
        actorName: quotationActorName(user),
        reason,
        kind: QUOTATION_CANCELLATION_KIND.MANUAL,
        cancelledAt: new Date().toISOString(),
        transaction,
      });
      await this.auditLifecycle({
        current,
        actor: user,
        toStatus: QUOTATION_STATUS.CANCELLED,
        action: QUOTATION_LIFECYCLE_ACTION.CANCEL,
        transaction,
        reason,
      });
    });

    return this.getById(id);
  }
  async restore(
    id: string,
    input: QuotationCancellationDto,
    user: IUser,
  ): Promise<IQuotationDetailView> {
    if (user.role !== USER_ROLES.SYSTEM_ADMIN) {
      throw new ForbiddenException('רק מנהל מערכת רשאי לשחזר הצעת מחיר');
    }
    await this.transactions.run(async (transaction): Promise<void> => {
      const current = await this.linkedDocument(id, transaction);
      this.assertVersion(current, input.version);
      const restored = restoreQuotationCancellation({
        history: current.cancellationHistory,
        restoredById: user.id,
        restoredByName: quotationActorName(user),
        restoredAt: new Date().toISOString(),
      });
      if (
        current.status !== QUOTATION_STATUS.CANCELLED ||
        current.cancelledFromStatus === null ||
        restored === null ||
        restored.status !== current.cancelledFromStatus
      ) {
        throw new ConflictException('לא ניתן לשחזר את הצעת המחיר');
      }

      await this.repository.update(
        id,
        {
          status: restored.status,
          cancelledFromStatus: null,
          cancellationHistory: restored.history,
          updatedById: user.id,
          version: current.version + 1,
        },
        transaction,
      );
      await this.auditLifecycle({
        current,
        actor: user,
        toStatus: restored.status,
        action: QUOTATION_LIFECYCLE_ACTION.RESTORE,
        transaction,
      });
    });

    return this.getById(id);
  }
  async acknowledge(
    id: string,
    input: AcknowledgeWarningsDto,
    userId: string,
  ): Promise<IQuotationDetailView> {
    await this.transactions.run(async (transaction) => {
      const current = await this.linkedDocument(id, transaction);
      this.assertVersion(current, input.version);
      if (current.status === QUOTATION_STATUS.APPROVED) {
        throw new ConflictException('הצעה מאושרת נעולה');
      }

      if (current.status === QUOTATION_STATUS.CANCELLED) {
        throw new ConflictException('הצעה מבוטלת נעולה');
      }

      const configuration = await this.rules.configuration(transaction);
      const checked = {
        ...(await this.currentCatalogueState(current, transaction)),
        ruleConfiguration: configuration.rules,
      };
      const valid = new Set(
        quotationWarnings(checked).map((warning) => warning.key),
      );
      if (input.warningKeys.some((key) => !valid.has(key))) {
        throw new BadRequestException('התראה לא תקפה; יש לרענן את ההצעה');
      }
      await this.repository.update(
        id,
        {
          ruleConfiguration: configuration.rules,
          acknowledgedWarnings: [...new Set(input.warningKeys)],
          version: current.version + 1,
          updatedById: userId,
        },
        transaction,
      );
    });
    return this.getById(id);
  }
  private async toPage(
    rows: Quotation[],
    query: GetQuotationsDto,
    transaction: Transaction,
  ): Promise<{ items: IQuotationView[]; nextCursor: string | null }> {
    const page = rows.slice(0, query.batchSize ?? 20);
    const ids = page.map((row) => row.id);
    const sections = await this.sections.list(ids, transaction);
    const items = await this.items.list(
      sections.map((section) => section.id),
      transaction,
    );
    const configuration = await this.rules.configuration(transaction);
    const catalogue = await this.catalogue.getByIds(
      items.map((item) => item.catalogueItemId),
      transaction,
    );
    const primaryProjects = await this.links.primaryProjects(ids, transaction);
    const statuses = new Map(
      catalogue.map((item) => [
        item.id,
        { status: item.status, description: item.description },
      ]),
    );
    const documents = page.map((row) => ({
      ...row.toJSON(),
      projectId: primaryProjects.get(row.id)?.id ?? null,
      ruleConfigFingerprint: validateRuleConfiguration(row.ruleConfiguration)
        .fingerprint,
      customerName: row.customerName,
      projectName: row.projectName,
      sections: sections
        .filter((section) => section.quotationId === row.id)
        .map((section) => ({
          ...section.toJSON(),
          items: items
            .filter((item) => item.sectionId === section.id)
            .map((item) => item.toJSON()),
        })),
    }));
    const views = documents.map((document) => {
      const usesApprovedSnapshot = hasApprovedQuotationSnapshot(document);
      const current = usesApprovedSnapshot
        ? document
        : this.overlayCatalogueStatuses(document, statuses);
      const rules = usesApprovedSnapshot
        ? {
            rules: document.ruleConfiguration,
            fingerprint: document.ruleConfigFingerprint,
          }
        : configuration;

      return quotationView({
        ...current,
        ruleConfiguration: rules.rules,
        ruleConfigFingerprint: rules.fingerprint,
        acknowledgedWarnings:
          rules.fingerprint === document.ruleConfigFingerprint
            ? document.acknowledgedWarnings
            : [],
      });
    });
    const last = page.at(-1);
    const nextCursor =
      rows.length > page.length && last
        ? encodeQuotationCursor({
            id: last.id,
            updatedAt: last.updatedAt.toISOString(),
            search: (query.search ?? '').trim(),
            status: query.status ?? null,
          })
        : null;
    return { items: views, nextCursor };
  }
  private async requireQuotation(
    id: string,
    transaction?: Transaction,
  ): Promise<Quotation> {
    const quotation = await this.repository.findById(id, transaction);
    if (!quotation) {
      throw new NotFoundException('הצעת המחיר לא נמצאה');
    }

    return quotation;
  }
  private async requireBuilding(
    quotationId: string,
    transaction?: Transaction,
  ): Promise<IQuotationPrimaryProject> {
    const primaryProject = await this.links.primaryProject(
      quotationId,
      transaction,
    );
    if (primaryProject?.kind !== CUSTOMER_PROJECT_KINDS.BUILDING) {
      throw new BadRequestException(QUOTATION_SHARING_MESSAGES.NOT_BUILDING);
    }

    return primaryProject;
  }
  private async linkableApartmentIds(
    scope: { quotationId: string; buildingId: string },
    transaction: Transaction,
  ): Promise<Set<string>> {
    const apartments = await this.projects.listBuildingApartments(
      scope.buildingId,
      transaction,
    );
    const existingLinks = await this.links.apartmentLinks(
      [scope.quotationId],
      transaction,
    );
    const keptIds = (existingLinks.get(scope.quotationId) ?? []).map(
      (link) => link.apartmentId,
    );
    return new Set([
      ...apartments.map((apartment) => apartment.id),
      ...keptIds,
    ]);
  }
  private async assertSharingKeepsContext(
    current: IQuotationDocument,
    input: SaveQuotationDto,
    transaction: Transaction,
  ): Promise<void> {
    const isProjectChanging = input.projectId !== current.projectId;
    const isCustomerChanging = input.customerId !== current.customerId;
    if (!isProjectChanging && !isCustomerChanging) {
      return;
    }

    const apartmentLinkCount = await this.links.countApartmentLinks(
      current.id,
      transaction,
    );
    if (apartmentLinkCount > 0) {
      throw new ConflictException(
        QUOTATION_SHARING_MESSAGES.LINKS_LOCK_CONTEXT,
      );
    }
  }
  private async currentCatalogueState(
    quotation: IQuotationDocument,
    transaction: Transaction,
  ): Promise<IQuotationDocument> {
    const rows = await this.catalogue.getByIds(
      quotation.sections.flatMap((section) =>
        section.items.map((item) => item.catalogueItemId),
      ),
      transaction,
    );
    const statuses = new Map(
      rows.map((item) => [
        item.id,
        { status: item.status, description: item.description },
      ]),
    );
    return this.overlayCatalogueStatuses(quotation, statuses);
  }
  private overlayCatalogueStatuses(
    quotation: IQuotationDocument,
    statuses: Map<string, { status: string; description: string }>,
  ): IQuotationDocument {
    return {
      ...quotation,
      sections: quotation.sections.map((section) => ({
        ...section,
        items: section.items.map((item) => ({
          ...item,
          catalogueStatus:
            statuses.get(item.catalogueItemId)?.status ?? item.catalogueStatus,
          catalogueDescription: statuses.get(item.catalogueItemId)?.description,
        })),
      })),
    };
  }
  private assertReviewReturnActor(actor: IAuthorizedUser): void {
    const mayReturnReview = actor.assignedRoles.some(
      (role): boolean =>
        role === USER_ROLES.SYSTEM_ADMIN ||
        role === USER_ROLES.ENGINEERING_LEAD,
    );
    if (!mayReturnReview) {
      throw new ForbiddenException('אין הרשאה להחזיר הצעה לתיקון');
    }
  }
  private async auditLifecycle(input: IQuotationLifecycleInput): Promise<void> {
    const { current, actor, toStatus, action, transaction } = input;
    const reason = input.reason ?? null;
    const {
      approvedAt,
      approvedById,
      acknowledgedWarnings,
      ruleConfiguration,
      paymentTerms,
      paymentTermsNote,
      paymentSchedule,
      rejectionHistory,
      cancellationHistory,
    } = current;
    const eventId = randomUUID();
    await this.repository.appendLifecycleEvent(
      {
        id: eventId,
        quotationId: current.id,
        action,
        fromStatus: current.status,
        toStatus,
        actorId: actor.id,
        actorName: quotationActorName(actor),
        occurredAt: new Date().toISOString(),
        quotationVersion: current.version + 1,
        reason,
        evidence: {
          approvedAt,
          approvedById,
          acknowledgedWarnings,
          ruleConfiguration,
          paymentTerms,
          paymentTermsNote,
          paymentSchedule,
          rejectionHistory,
          cancellationHistory,
        },
      },
      transaction,
    );
    await this.approvalTasks.sync(
      current,
      toStatus,
      { id: actor.id, role: actor.role },
      transaction,
    );
    const approvalActions: QuotationLifecycleActionType[] = [
      QUOTATION_LIFECYCLE_ACTION.SUBMIT,
      QUOTATION_LIFECYCLE_ACTION.APPROVE,
      QUOTATION_LIFECYCLE_ACTION.RETURN,
      QUOTATION_LIFECYCLE_ACTION.REJECT,
    ];
    const defaultPermission = approvalActions.includes(action)
      ? PERMISSIONS.QUOTATIONS_APPROVE
      : PERMISSIONS.QUOTATIONS_UPDATE;
    const publicationPermission = input.permission ?? defaultPermission;
    const publishes =
      toStatus === QUOTATION_STATUS.REVIEW ||
      toStatus === QUOTATION_STATUS.APPROVED;
    const publicationDocument = publishes
      ? await this.document(current.id, transaction)
      : { ...current, status: toStatus, version: current.version + 1 };
    await this.publications.lifecycle({
      eventId,
      permission: publicationPermission,
      actorId: actor.id,
      transaction,
      document: publicationDocument,
    });
  }
  private assertVersion(current: IQuotationDocument, version: number): void {
    if (current.version !== version) {
      throw new ConflictException('ההצעה עודכנה במקביל. יש לרענן לפני שמירה');
    }
  }
  private async cancelQuotation(input: ICancelQuotationInput): Promise<void> {
    if (input.quotation.status === QUOTATION_STATUS.CANCELLED) {
      throw new ConflictException('הצעת המחיר כבר מבוטלת');
    }

    const fromStatus = input.quotation.status;

    await this.repository.update(
      input.quotation.id,
      {
        status: QUOTATION_STATUS.CANCELLED,
        cancelledFromStatus: fromStatus,
        cancellationHistory: appendQuotationCancellation({
          history: input.quotation.cancellationHistory,
          fromStatus,
          cancelledById: input.actorId,
          cancelledByName: input.actorName,
          reason: input.reason,
          kind: input.kind,
          cancelledAt: input.cancelledAt,
        }),
        updatedById: input.actorId,
        version: input.quotation.version + 1,
      },
      input.transaction,
    );
  }
  private assertCancellationManager(user: IUser): void {
    const canManageCancellation =
      ENGINEERING_USER_ROLES.some((role) => role === user.role) ||
      user.role === USER_ROLES.SYSTEM_ADMIN;
    if (!canManageCancellation) {
      throw new ForbiddenException('אין הרשאה לבטל או לשחזר הצעות מחיר');
    }
  }
  private async linkedDocument(
    id: string,
    transaction: Transaction,
  ): Promise<IQuotationDocument> {
    const quotation = await this.document(id, transaction);
    await this.validateProject(
      quotation.customerId,
      quotation.projectId,
      transaction,
    );

    return quotation;
  }

  private async validateProject(
    customerId: string,
    projectId: string | null,
    transaction: Transaction,
    manualCreation = false,
  ): Promise<string> {
    if (!projectId) {
      throw new BadRequestException('יש לשייך את הצעת המחיר לתיק');
    }

    const project = await this.projects.quotationContext(
      projectId,
      transaction,
    );
    if (project.customerId !== customerId) {
      throw new BadRequestException('התיק אינו משויך ללקוח שנבחר');
    }
    if (manualCreation && isAutomaticQuotationProject(project))
      throw new ConflictException(AUTOMATIC_QUOTATION_MESSAGE);
    return projectId;
  }

  private async validateSalesAgent(
    salesAgentId: string | null,
    actor: IAuthorizedUser,
    transaction: Transaction,
  ): Promise<void> {
    if (salesAgentId === null) {
      return;
    }

    assertPermissions(actor, PERMISSIONS.EMPLOYEES_READ);

    const salesAgent = await this.users.findById(salesAgentId, transaction);
    const hasEligibleRole = QUOTATION_AGENT_ELIGIBLE_ROLES.some((role) =>
      salesAgent?.assignedRoles?.includes(role),
    );

    if (!salesAgent || !hasEligibleRole) {
      throw new BadRequestException('יש לבחור עובד הנדסה או מנהל מערכת פעיל');
    }
  }
}
