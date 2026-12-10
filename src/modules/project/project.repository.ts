import {
  Op,
  Sequelize,
  Includeable,
  Transaction,
  WhereOptions,
} from 'sequelize';

import {
  IProject,
  IProjectFilter,
  IProjectStageCount,
  IApartmentDocuments,
  IProjectQuotationContext,
  TProjectUpdateAttributes,
  TProjectCreationAttributes,
  IApartmentCommercialSummary,
} from './interfaces/project.interface';

import {
  toCursorPage,
  buildCursorWhere,
  CURSOR_ORDER_BY_DIRECTION,
} from '@Utilities/cursor-pagination.utility';

import {
  toProjectNamePage,
  type ProjectNameSort,
  projectNamePageOptions,
} from './utilities/project-name-page.utility';

import { QueryTypes } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { Literal } from 'sequelize/types/utils';
import { Project } from './entities/project.entity';
import { User } from '@Modules/user/entities/user.entity';
import { InternalServerErrorException } from '@nestjs/common';
import { PROJECT_NAME } from './constants/project-name.constant';
import { CURSOR_DIRECTIONS } from '@Constants/pagination.constant';
import { Customer } from '@Modules/customer/entities/customer.entity';
import { DRIVE_FILE_URL } from './constants/project-apartment.constant';
import { ICursorPage, ICursorBatch } from '@Interfaces/cursor-page.interface';
import { CUSTOMER_SEARCH_INCLUDE } from './constants/project-include.constant';
import { toContainsPattern, whereWhenPresent } from '@Utilities/query.utility';
import { ProjectType } from '@Modules/project-type/entities/project-type.entity';
import { ProjectStage } from '@Modules/project-stage/entities/project-stage.entity';
import type { IApartmentSearchHit } from './interfaces/apartment-search-hit.interface';
import { ProjectMember } from '@Modules/project-member/entities/project-member.entity';
import { rethrowProjectWriteConflict } from './utilities/project-write-conflict.utility';
import { BUILDING_INHERITANCE_ATTRIBUTES } from './constants/project-inheritance.constant';
import { CustomerContact } from '@Modules/customer-contact/entities/customer-contact.entity';
import { calculateQuotation } from '@Modules/quotation/utilities/quotation-calculation.utility';
import { PUBLICATION_KIND } from '@Modules/quotation-publication/constants/publication.constant';
import { buildCustomerReferenceInclude } from '@Modules/customer/constants/customer-reference.constant';

interface IOrderedQuotationRow {
  vatRate: string;
  projectId: string;
  quotationId: string;
  discountPercent: string;
  developerPercent: string;
  targetPretaxAmount: string | null;
}

@Injectable()
export class ProjectRepository {
  async findDriveFolderOwners(
    transaction?: Transaction,
  ): Promise<Pick<IProject, 'id' | 'driveFolderId' | 'parentProjectId'>[]> {
    const projects = await Project.findAll({
      where: { driveFolderId: { [Op.ne]: null } },
      attributes: ['id', 'driveFolderId', 'parentProjectId'],
      transaction,
    });
    return projects.map((project) => project.get({ plain: true }));
  }

  async findCommercialSummaries(
    projectIds: string[],
  ): Promise<Map<string, IApartmentCommercialSummary>> {
    const summaries = new Map<string, IApartmentCommercialSummary>();
    const database = Project.sequelize;
    if (!database) {
      throw new InternalServerErrorException('Project database is unavailable');
    }
    if (projectIds.length === 0) {
      return summaries;
    }

    const [quotations, orders, plans] = await Promise.all([
      database.query<{ projectId: string; status: string; number: string }>(
        `SELECT DISTINCT ON (qp.project_id) qp.project_id AS "projectId", q.status, q.number
        FROM quotation_projects qp
        JOIN quotations q ON q.id = qp.quotation_id AND q.deleted_at IS NULL
        WHERE qp.project_id = ANY($projectIds::uuid[])
        ORDER BY qp.project_id, q.created_at DESC`,
        { type: QueryTypes.SELECT, bind: { projectIds } },
      ),
      database.query<IOrderedQuotationRow>(
        `SELECT DISTINCT ON (qp.project_id) qp.project_id AS "projectId", q.id AS "quotationId",
          q.discount_percent AS "discountPercent", q.developer_percent AS "developerPercent", q.target_pretax_amount AS "targetPretaxAmount", q.vat_rate AS "vatRate"
        FROM quotation_projects qp
        JOIN quotations q ON q.id = qp.quotation_id AND q.deleted_at IS NULL AND q.status = 'approved'
        LEFT JOIN quotation_customer_deliveries d ON d.quotation_id = q.id AND d.source_version = q.version
        WHERE qp.project_id = ANY($projectIds::uuid[])
          AND (d.quotation_id IS NULL OR d.accepted_at IS NOT NULL)
        ORDER BY qp.project_id, q.created_at DESC`,
        { type: QueryTypes.SELECT, bind: { projectIds } },
      ),
      database.query<{ projectId: string; status: string; version: number }>(
        `SELECT DISTINCT ON (project_id) project_id AS "projectId", status, version
        FROM engineering_drawings
        WHERE project_id = ANY($projectIds::uuid[])
        ORDER BY project_id, version DESC`,
        { type: QueryTypes.SELECT, bind: { projectIds } },
      ),
    ]);
    const orderedIds = new Set(orders.map((row) => row.projectId));
    const orderTotals = await this.findOrderTotals(orders);
    const documents = await this.findApartmentDocuments(projectIds);
    const quotationById = new Map(
      quotations.map((row) => [row.projectId, row]),
    );
    const planById = new Map(plans.map((row) => [row.projectId, row]));

    for (const id of projectIds) {
      const quotation = quotationById.get(id);
      const plan = planById.get(id);
      summaries.set(id, {
        hasOrder: orderedIds.has(id),
        documents: documents.get(id) ?? {
          plans: [],
          orders: [],
          quotations: [],
        },
        orderTotal: orderTotals.get(id) ?? null,
        plan: plan ? { status: plan.status, version: plan.version } : null,
        quotation: quotation
          ? { status: quotation.status, number: quotation.number }
          : null,
      });
    }

    return summaries;
  }

  private async findApartmentDocuments(
    projectIds: string[],
  ): Promise<Map<string, IApartmentDocuments>> {
    const documents = new Map<string, IApartmentDocuments>();
    const database = Project.sequelize;
    if (!database) {
      throw new InternalServerErrorException('Project database is unavailable');
    }

    const [published, drawings] = await Promise.all([
      database.query<{
        kind: string;
        number: string;
        fileId: string;
        projectId: string;
        sourceVersion: number;
      }>(
        `SELECT qp.project_id AS "projectId", c.desired_kind AS kind, q.number, c.file_id AS "fileId", c.source_version AS "sourceVersion"
        FROM quotation_publication_cycles c
        JOIN quotation_projects qp ON qp.quotation_id = c.quotation_id
        JOIN quotations q ON q.id = c.quotation_id AND q.deleted_at IS NULL
        WHERE qp.project_id = ANY($projectIds::uuid[]) AND c.file_id IS NOT NULL AND c.actual_hash IS NOT NULL
        ORDER BY q.created_at DESC, c.source_version DESC, c.generation DESC`,
        { type: QueryTypes.SELECT, bind: { projectIds } },
      ),
      database.query<{ projectId: string; version: number; driveId: string }>(
        `SELECT project_id AS "projectId", version, drive_id AS "driveId"
        FROM engineering_drawings
        WHERE project_id = ANY($projectIds::uuid[])
        ORDER BY project_id, version DESC`,
        { type: QueryTypes.SELECT, bind: { projectIds } },
      ),
    ]);
    const entry = (id: string): IApartmentDocuments => {
      const existing = documents.get(id);
      if (existing) {
        return existing;
      }
      const created: IApartmentDocuments = {
        plans: [],
        orders: [],
        quotations: [],
      };
      documents.set(id, created);
      return created;
    };

    for (const row of published) {
      const target = entry(row.projectId);
      const link = {
        label: `${row.number} · גרסה ${row.sourceVersion}`,
        url: `${DRIVE_FILE_URL}${encodeURIComponent(row.fileId)}`,
      };
      (row.kind === PUBLICATION_KIND.ORDER
        ? target.orders
        : target.quotations
      ).push(link);
    }
    for (const row of drawings) {
      entry(row.projectId).plans.push({
        label: `גרסה ${row.version}`,
        url: `${DRIVE_FILE_URL}${encodeURIComponent(row.driveId)}`,
      });
    }

    return documents;
  }

  private async findOrderTotals(
    orders: IOrderedQuotationRow[],
  ): Promise<Map<string, string>> {
    const totals = new Map<string, string>();
    const database = Project.sequelize;
    if (!database || orders.length === 0) {
      return totals;
    }

    const quotationIds = [...new Set(orders.map((row) => row.quotationId))];
    const items = await database.query<{
      quotationId: string;
      quantity: string;
      quotedPrice: string;
      sku: string;
      description: string;
      equipmentRole: string | null;
    }>(
      `SELECT s.quotation_id AS "quotationId", i.quantity, i.quoted_price AS "quotedPrice", i.sku, i.description, i.equipment_role AS "equipmentRole"
      FROM quotation_items i
      JOIN quotation_sections s ON s.id = i.section_id AND s.deleted_at IS NULL
      WHERE i.deleted_at IS NULL AND s.quotation_id = ANY($quotationIds::uuid[])`,
      { type: QueryTypes.SELECT, bind: { quotationIds } },
    );
    const itemsByQuotation = new Map<string, typeof items>();
    for (const item of items) {
      itemsByQuotation.set(item.quotationId, [
        ...(itemsByQuotation.get(item.quotationId) ?? []),
        item,
      ]);
    }

    for (const order of orders) {
      totals.set(
        order.projectId,
        calculateQuotation({
          ...order,
          sections: [{ items: itemsByQuotation.get(order.quotationId) ?? [] }],
        }).total,
      );
    }

    return totals;
  }

  async findTopLevelDriveProjects(): Promise<
    Pick<IProject, 'id' | 'name' | 'phase' | 'customerName' | 'driveFolderId'>[]
  > {
    const projects = await Project.findAll({
      where: { driveFolderId: { [Op.ne]: null }, parentProjectId: null },
      attributes: ['id', 'name', 'phase', 'customerName', 'driveFolderId'],
      include: [{ model: Customer, attributes: ['name'], paranoid: false }],
      order: [['name', 'ASC']],
    });

    return projects.map((project) => {
      const plain = project.get({ plain: true });

      return {
        ...plain,
        customerName: plain.customerName ?? plain.customer?.name ?? null,
      };
    });
  }

  async findOtherProjectDriveRoots(projectId: string): Promise<string[]> {
    const projects = await Project.findAll({
      paranoid: false,
      attributes: ['driveFolderId'],
      where: { id: { [Op.ne]: projectId }, driveFolderId: { [Op.ne]: null } },
    });

    return projects.flatMap(({ driveFolderId }) => driveFolderId ?? []);
  }

  async isNameAvailable(
    name: string,
    excludeId: string | null,
  ): Promise<boolean> {
    const database = Project.sequelize;
    if (!database) {
      throw new InternalServerErrorException('Project database is unavailable');
    }

    const rows = await database.query<{ exists: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM projects WHERE deleted_at IS NULL AND btrim(name, $trimCharacters) COLLATE "C" = $name COLLATE "C" AND ($excludedId::uuid IS NULL OR id <> $excludedId::uuid)) AS "exists"',
      {
        type: QueryTypes.SELECT,
        bind: {
          name: name.trim(),
          excludedId: excludeId,
          trimCharacters: PROJECT_NAME.TRIM_CHARACTERS,
        },
      },
    );
    const exists = rows.at(0)?.exists;
    if (typeof exists !== 'boolean') {
      throw new InternalServerErrorException(
        'Invalid project name availability result',
      );
    }

    return !exists;
  }

  async findQuotationContext(
    id: string,
    transaction: Transaction,
  ): Promise<IProjectQuotationContext | null> {
    const project = await Project.findByPk(id, {
      attributes: ['id', 'customerId', 'parentProjectId'],
      include: [
        {
          model: ProjectType,
          attributes: ['canHaveApartments', 'detailFieldSet'],
        },
      ],
      lock: { level: transaction.LOCK.SHARE, of: Project },
      transaction,
    });
    return project?.get({ plain: true }) ?? null;
  }

  async findById(
    id: string,
    transaction?: Transaction,
  ): Promise<IProject | null> {
    const project = await Project.findByPk(id, {
      transaction,
      include: [
        ...this.buildCardIncludes(),
        {
          model: Customer,
          paranoid: false,
          include: [{ model: CustomerContact, as: 'primaryContact' }],
        },
        { model: User, as: 'createdBy', paranoid: false },
        {
          model: Project,
          as: 'parentProject',
          attributes: BUILDING_INHERITANCE_ATTRIBUTES,
          include: [buildCustomerReferenceInclude(), this.buildMemberInclude()],
        },
      ],
    });

    return project?.get({ plain: true }) ?? null;
  }

  lockForUpdate(id: string, transaction: Transaction): Promise<Project | null> {
    return Project.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  }

  findLiveApartmentByNumber(
    buildingId: string,
    apartmentNumber: string,
    transaction?: Transaction,
  ): Promise<Project | null> {
    return Project.findOne({
      transaction,
      where: {
        parentProjectId: buildingId,
        customerApartment: apartmentNumber,
      },
    });
  }

  async findLiveApartments(
    buildingId: string,
    transaction?: Transaction,
  ): Promise<IProject[]> {
    const apartments = await Project.findAll({
      transaction,
      where: { parentProjectId: buildingId },
      include: [
        {
          model: Customer,
          paranoid: false,
          attributes: ['id', 'name'],
          include: [{ model: CustomerContact, as: 'primaryContact' }],
        },
      ],
    });

    return apartments.map((apartment) => apartment.get({ plain: true }));
  }

  countLiveApartments(buildingId: string): Promise<number> {
    return Project.count({ where: { parentProjectId: buildingId } });
  }

  /** What a project holds that must be removed first: live quotations, plans and open tasks. */
  async countDeletionBlockers(projectId: string): Promise<{
    plans: number;
    openTasks: number;
    quotations: number;
  }> {
    const database = Project.sequelize;
    if (!database) {
      throw new Error('Project model is not bound to a database');
    }
    const [row] = await database.query<{
      plans: number;
      openTasks: number;
      quotations: number;
    }>(
      `SELECT
         (SELECT count(*)::int FROM quotation_projects qp
            JOIN quotations q ON q.id = qp.quotation_id AND q.deleted_at IS NULL
           WHERE qp.project_id = $id) AS quotations,
         (SELECT count(*)::int FROM engineering_drawings WHERE project_id = $id)
         + (SELECT count(*)::int FROM execution_plan_submissions WHERE project_id = $id) AS plans,
         (SELECT count(*)::int FROM tasks
           WHERE project_id = $id AND deleted_at IS NULL AND status <> 'completed') AS "openTasks"`,
      { type: QueryTypes.SELECT, bind: { id: projectId } },
    );

    return row;
  }

  countApartmentsEverCreated(
    buildingId: string,
    transaction?: Transaction,
  ): Promise<number> {
    return Project.count({
      transaction,
      where: { parentProjectId: buildingId },
      paranoid: false,
    });
  }

  async findByFilter(
    filter: IProjectFilter,
    batch: ICursorBatch,
    nameSort?: ProjectNameSort,
  ): Promise<ICursorPage<IProject>> {
    const byName = nameSort
      ? projectNamePageOptions(nameSort, batch.batchCursor)
      : null;
    const direction = batch.direction ?? CURSOR_DIRECTIONS.NEWEST_FIRST;
    const customerInclude: Includeable = filter.parentProjectId
      ? {
          model: Customer,
          paranoid: false,
          include: [{ model: CustomerContact, as: 'primaryContact' }],
        }
      : CUSTOMER_SEARCH_INCLUDE;
    const rows = await Project.findAll({
      where: {
        [Op.and]: [
          ...this.buildFilterWhere(filter),
          ...(byName?.where ?? buildCursorWhere(batch.batchCursor, direction)),
        ],
      },
      include: [...this.buildCardIncludes(), customerInclude],
      attributes: {
        include: [
          this.buildApartmentCountAttribute(),
          this.buildCollectedPercentAttribute(),
          this.buildOrderTotalAttribute(),
          this.buildPaidTotalAttribute(),
          [Sequelize.col('customer.name'), 'linkedCustomerName'],
        ],
      },
      order: byName?.order ?? CURSOR_ORDER_BY_DIRECTION[direction],
      ...(byName && { replacements: byName.replacements }),
      limit: batch.batchSize + 1,
    });

    const items = rows.map((row) => row.get({ plain: true }));
    return nameSort
      ? toProjectNamePage(items, batch.batchSize, nameSort)
      : toCursorPage(items, batch.batchSize);
  }

  async isCodeTaken(code: string): Promise<boolean> {
    const matchingCount = await Project.count({
      where: { code },
      paranoid: false,
    });

    return matchingCount > 0;
  }

  async countGroupedByStage(
    filter: IProjectFilter,
  ): Promise<IProjectStageCount[]> {
    const groupedCounts = await Project.count({
      include: [CUSTOMER_SEARCH_INCLUDE],
      where: { [Op.and]: this.buildFilterWhere(filter) },
      group: ['stageId'],
    });

    return groupedCounts.flatMap(({ stageId, count }) =>
      typeof stageId === 'string' ? [{ stageId, count }] : [],
    );
  }

  countByFilter(filter: IProjectFilter): Promise<number> {
    return Project.count({
      include: [CUSTOMER_SEARCH_INCLUDE],
      where: { [Op.and]: this.buildFilterWhere(filter) },
    });
  }

  countByStage(stageId: string): Promise<number> {
    return Project.count({ where: { stageId } });
  }

  async create(
    attributes: TProjectCreationAttributes,
    transaction?: Transaction,
  ): Promise<Project> {
    try {
      return await Project.create(
        { ...attributes, name: attributes.name.trim() },
        { transaction },
      );
    } catch (error) {
      return rethrowProjectWriteConflict(error);
    }
  }

  async update(
    id: string,
    attributes: TProjectUpdateAttributes,
    transaction?: Transaction,
  ): Promise<boolean> {
    try {
      const [updatedCount] = await Project.update(attributes, {
        where: { id },
        transaction,
      });

      return updatedCount > 0;
    } catch (error) {
      return rethrowProjectWriteConflict(error);
    }
  }

  async updateDriveFolderId(
    id: string,
    driveFolderId: string,
    transaction?: Transaction,
  ): Promise<boolean> {
    const [updatedCount] = await Project.update(
      { driveFolderId },
      { where: { id }, transaction },
    );

    return updatedCount > 0;
  }

  async markDriveFolderLinked(id: string): Promise<void> {
    await Project.update({ driveFolderLinked: true }, { where: { id } });
  }

  async updateSharedDocumentFileId(
    id: string,
    sharedDocumentFileId: string | null,
  ): Promise<boolean> {
    const [updatedCount] = await Project.update(
      { sharedDocumentFileId },
      { where: { id, parentProjectId: null } },
    );

    return updatedCount > 0;
  }

  async setArchived(id: string, archived: boolean): Promise<boolean> {
    const [updatedCount] = await Project.update(
      { archivedAt: archived ? new Date() : null },
      { where: { id, parentProjectId: null } },
    );

    return updatedCount > 0;
  }

  async softDelete(id: string, transaction?: Transaction): Promise<boolean> {
    const deletedCount = await Project.destroy({ where: { id }, transaction });

    return deletedCount > 0;
  }

  private buildCardIncludes(): Includeable[] {
    return [
      { model: ProjectType },
      { model: ProjectStage, paranoid: false },
      this.buildMemberInclude(),
    ];
  }

  private buildMemberInclude(): Includeable {
    return {
      model: ProjectMember,
      separate: true,
      include: [{ model: User, paranoid: false }],
    };
  }

  private buildApartmentCountAttribute(): [Literal, string] {
    return [
      Sequelize.literal(
        '(SELECT COUNT(*)::int FROM projects AS apartments WHERE apartments.parent_project_id = "Project"."id" AND apartments.deleted_at IS NULL)',
      ),
      'apartmentCount',
    ];
  }

  /** Sum of the building's developer orders (NULL when it has none). */
  private buildOrderTotalAttribute(): [Literal, string] {
    return [
      Sequelize.literal(
        '(SELECT SUM(o.amount)::float FROM project_developer_orders AS o WHERE o.project_id = "Project"."id" AND o.deleted_at IS NULL)',
      ),
      'orderTotal',
    ];
  }

  /** Sum of the amounts paid on the building's bills (NULL when it has no bill). */
  private buildPaidTotalAttribute(): [Literal, string] {
    return [
      Sequelize.literal(
        '(SELECT SUM(COALESCE(b.paid_amount, 0))::float FROM project_bills AS b WHERE b.project_id = "Project"."id" AND b.deleted_at IS NULL)',
      ),
      'paidTotal',
    ];
  }

  /** Share of the collection milestones already reached (NULL when the project has none). */
  private buildCollectedPercentAttribute(): [Literal, string] {
    return [
      Sequelize.literal(
        '(SELECT SUM(CASE WHEN m.is_reached THEN m.percent ELSE 0 END)::float FROM project_payment_milestones AS m WHERE m.project_id = "Project"."id")',
      ),
      'collectedPercent',
    ];
  }

  private buildFilterWhere(filter: IProjectFilter): WhereOptions<Project>[] {
    return [
      { parentProjectId: filter.parentProjectId },
      ...(filter.archived ? [] : [{ archivedAt: null }]),
      ...whereWhenPresent(filter.stageId, (stageId) => ({ stageId })),
      ...whereWhenPresent(filter.projectTypeId, (projectTypeId) => ({
        projectTypeId: projectTypeId.includes(',')
          ? { [Op.in]: projectTypeId.split(',') }
          : projectTypeId,
      })),
      ...whereWhenPresent(filter.phase, (phase) => ({
        // A project with no phase set counts as "not started" (as the cards show it).
        phase: phase === 'not_started' ? { [Op.or]: [phase, null] } : phase,
      })),
      ...whereWhenPresent(filter.projectIds, (projectIds) => ({
        id: { [Op.in]: projectIds },
      })),
      ...whereWhenPresent(filter.search, (search) =>
        this.buildSearchWhere(search),
      ),
    ];
  }

  /** Apartments (child projects) whose name or tenant matches, with the building they belong to. */
  async searchApartments(
    search: string,
    limit: number,
  ): Promise<IApartmentSearchHit[]> {
    const pattern = toContainsPattern(search);
    const rows = await Project.findAll({
      attributes: ['id', 'name', 'customerName', 'customerApartment'],
      where: {
        parentProjectId: { [Op.ne]: null },
        archivedAt: null,
        [Op.or]: [
          { name: { [Op.iLike]: pattern } },
          { customerName: { [Op.iLike]: pattern } },
          { customerApartment: { [Op.iLike]: pattern } },
        ],
      },
      include: [
        { model: Project, as: 'parentProject', attributes: ['id', 'name'] },
      ],
      order: [['name', 'ASC']],
      limit,
    });

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      tenantName: row.customerName,
      buildingId: row.parentProject?.id ?? '',
      buildingName: row.parentProject?.name ?? '',
    }));
  }

  private buildSearchWhere(search: string): WhereOptions<Project> {
    const pattern = toContainsPattern(search);

    return {
      [Op.or]: [
        { name: { [Op.iLike]: pattern } },
        { code: { [Op.iLike]: pattern } },
        { customerName: { [Op.iLike]: pattern } },
        { address: { [Op.iLike]: pattern } },
        { addressCity: { [Op.iLike]: pattern } },
        { customerAddress: { [Op.iLike]: pattern } },
        { customerCity: { [Op.iLike]: pattern } },
        { '$customer.name$': { [Op.iLike]: pattern } },
        { customerApartment: { [Op.iLike]: pattern } },
      ],
    };
  }
}
