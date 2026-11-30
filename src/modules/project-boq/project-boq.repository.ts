import { Sequelize } from 'sequelize-typescript';
import { Op, QueryTypes, Transaction } from 'sequelize';
import { User } from '@Modules/user/entities/user.entity';
import { ProjectBoq } from './entities/project-boq.entity';
import { ProviderNames } from '@Providers/database/provider-names';
import { ProjectBoqLine } from './entities/project-boq-line.entity';
import { Injectable, Inject, ConflictException } from '@nestjs/common';
import { Quotation } from '@Modules/quotation/entities/quotation.entity';
import { ProjectBoqRevision } from './entities/project-boq-revision.entity';
import { QUOTATION_STATUS } from '@Modules/quotation/constants/quotation.constant';
import type { IProjectEstimateAreas } from './interfaces/project-boq-jenny.interface';
import { PurchaseRecord } from '@Modules/purchase-record/entities/purchase-record.entity';
import { QuotationProject } from '@Modules/quotation-project/entities/quotation-project.entity';
import { PurchaseRecordLine } from '@Modules/purchase-record/entities/purchase-record-line.entity';
import { PURCHASE_RECORD_STATUS } from '@Modules/purchase-record/constants/purchase-record.constant';
import { PurchaseRecordCorrection } from '@Modules/purchase-record/entities/purchase-record-correction.entity';

@Injectable()
export class ProjectBoqRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async projectQuotations(projectId: string): Promise<Quotation[]> {
    const links = await QuotationProject.findAll({ where: { projectId } });
    return Quotation.findAll({
      where: {
        id: { [Op.in]: links.map((link) => link.quotationId) },
        status: { [Op.ne]: QUOTATION_STATUS.CANCELLED },
      },
      order: [['number', 'DESC']],
    });
  }

  projectEstimateAreas(projectId: string): Promise<IProjectEstimateAreas[]> {
    return this.sequelize.query<IProjectEstimateAreas>(
      `SELECT name, COALESCE(contents->'areas', '[]'::jsonb) AS areas
        FROM engineering_estimates WHERE project_id = $projectId
        ORDER BY updated_at DESC`,
      { bind: { projectId }, type: QueryTypes.SELECT },
    );
  }

  async activePurchaseLedger(
    projectId: string,
    transaction: Transaction,
  ): Promise<{
    lines: PurchaseRecordLine[];
    corrections: PurchaseRecordCorrection[];
  }> {
    const records = await PurchaseRecord.findAll({
      where: {
        projectId,
        status: {
          [Op.in]: [
            PURCHASE_RECORD_STATUS.REQUESTED,
            PURCHASE_RECORD_STATUS.REVIEWED,
            PURCHASE_RECORD_STATUS.APPROVED,
            PURCHASE_RECORD_STATUS.ORDERED,
          ],
        },
      },
      transaction,
    });
    const lines =
      records.length === 0
        ? []
        : await PurchaseRecordLine.findAll({
            where: {
              recordId: { [Op.in]: records.map((record) => record.id) },
            },
            transaction,
          });
    const corrections =
      lines.length === 0
        ? []
        : await PurchaseRecordCorrection.findAll({
            where: { recordLineId: { [Op.in]: lines.map((line) => line.id) } },
            transaction,
          });
    return { lines, corrections };
  }
  async userNames(ids: string[]): Promise<Map<string, string>> {
    const users = await User.findAll({
      where: { id: { [Op.in]: [...new Set(ids)] } },
      attributes: ['id', 'firstName', 'lastName'],
    });
    return new Map(
      users.map((user) => [
        user.id,
        [user.firstName, user.lastName].filter(Boolean).join(' '),
      ]),
    );
  }
  list(projectId: string): Promise<ProjectBoq[]> {
    return ProjectBoq.findAll({
      where: { projectId },
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
    });
  }
  async find(
    projectId: string,
    transaction?: Transaction,
  ): Promise<ProjectBoq | null> {
    const documents = await ProjectBoq.findAll({
      where: { projectId },
      limit: 2,
      transaction,
      lock: transaction?.LOCK.UPDATE,
    });
    if (documents.length > 1) {
      throw new ConflictException(
        'בפרויקט יש כמה כתבי רכש; יש לבחור מסמך מסוים',
      );
    }

    return documents[0] ?? null;
  }
  lines(boqId: string, transaction?: Transaction): Promise<ProjectBoqLine[]> {
    return ProjectBoqLine.findAll({
      where: { boqId },
      order: [['displayOrder', 'ASC']],
      transaction,
    });
  }
  async sources(projectId: string): Promise<Quotation[]> {
    const links = await QuotationProject.findAll({
      where: { projectId, isPrimary: true },
    });
    return Quotation.findAll({
      where: {
        id: { [Op.in]: links.map((link) => link.quotationId) },
        status: QUOTATION_STATUS.APPROVED,
      },
      order: [['number', 'DESC']],
    });
  }
  create(
    projectId: string,
    actorId: string,
    transaction: Transaction,
  ): Promise<ProjectBoq> {
    return ProjectBoq.create(
      {
        projectId,
        createdById: actorId,
        updatedById: actorId,
        revision: 0,
        sourceQuotationId: null,
        sourceQuotationVersion: null,
      },
      { transaction },
    );
  }
  async softDelete(
    boq: ProjectBoq,
    actorId: string,
    transaction: Transaction,
  ): Promise<void> {
    await boq.update({ updatedById: actorId }, { transaction });
    await boq.destroy({ transaction });
  }
  update(
    boq: ProjectBoq,
    values: Partial<ProjectBoq>,
    transaction: Transaction,
  ): Promise<ProjectBoq> {
    return boq.update(values, { transaction });
  }
  async replaceLines(
    boqId: string,
    lines: object[],
    transaction: Transaction,
  ): Promise<void> {
    await ProjectBoqLine.destroy({ where: { boqId }, transaction });
    await ProjectBoqLine.bulkCreate(
      lines.map((line) => ({ ...line, boqId })),
      { transaction },
    );
  }
  updateLine(
    line: ProjectBoqLine,
    values: Partial<ProjectBoqLine>,
    transaction: Transaction,
  ): Promise<ProjectBoqLine> {
    return line.update(values, { transaction });
  }
  addLine(
    values: Parameters<typeof ProjectBoqLine.create>[0],
    transaction: Transaction,
  ): Promise<ProjectBoqLine> {
    return ProjectBoqLine.create(values, { transaction });
  }
  revision(
    boqId: string,
    revision: number,
  ): Promise<ProjectBoqRevision | null> {
    return ProjectBoqRevision.findOne({ where: { boqId, revision } });
  }
  recordRevision(
    boq: ProjectBoq,
    lines: ProjectBoqLine[],
    actorId: string,
    transaction: Transaction,
  ): Promise<ProjectBoqRevision> {
    return ProjectBoqRevision.create(
      {
        boqId: boq.id,
        revision: boq.revision,
        sourceQuotationId: boq.sourceQuotationId,
        sourceQuotationVersion: boq.sourceQuotationVersion,
        lines: lines.map((line) => ({
          id: line.id,
          materialId: line.materialId,
          sourceKey: line.sourceKey,
          systemTitle: line.systemTitle,
          componentTitle: line.componentTitle,
          materialCode: line.materialCode,
          materialName: line.materialName,
          materialCategory: line.materialCategory,
          materialSpecification: line.materialSpecification,
          materialUnit: line.materialUnit,
          sourceBasis: line.sourceBasis,
          proposedQuantity: line.proposedQuantity,
          requiredQuantity: line.requiredQuantity,
          quantityOverridden: line.quantityOverridden,
          estimatedUnitCost: line.estimatedUnitCost,
          reviewState: line.reviewState,
          notes: line.notes,
          sourceSnapshot: line.sourceSnapshot,
          displayOrder: line.displayOrder,
        })),
        createdById: actorId,
      },
      { transaction },
    );
  }
}
