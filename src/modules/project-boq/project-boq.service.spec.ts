import {
  MATERIAL_BASIS,
  MATERIAL_STATUS,
} from '@Modules/material/constants/material.constant';

import type {
  IQuotationDocument,
  IQuotationSectionDocument,
} from '@Modules/quotation/interfaces/quotation-document.interface';

import { randomUUID } from 'node:crypto';
import { mock } from 'jest-mock-extended';
import type { Transaction } from 'sequelize';
import { PROJECT_BOQ_REVIEW } from './constants';
import { ProjectBoqService } from './project-boq.service';
import type { ProjectBoq } from './entities/project-boq.entity';
import type { ProjectBoqRepository } from './project-boq.repository';
import type { ProjectService } from '@Modules/project/project.service';
import type { ProjectBoqLine } from './entities/project-boq-line.entity';
import type { MaterialService } from '@Modules/material/material.service';
import type { Material } from '@Modules/material/entities/material.entity';
import type { QuotationService } from '@Modules/quotation/quotation.service';
import { QUOTATION_STATUS } from '@Modules/quotation/constants/quotation.constant';
import type { CatalogueMaterialService } from '@Modules/material/catalogue-material.service';
import type { IQuotationItem } from '@Modules/quotation-item/interfaces/quotation-item.interface';
import type { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import type { IMaterialBreakdownLine } from '@Modules/material/interfaces/material-breakdown.interface';
import type { PurchaseRecordLine } from '@Modules/purchase-record/entities/purchase-record-line.entity';

const projectId = randomUUID();
const quoteId = randomUUID();
const itemId = randomUUID();
const materialId = randomUUID();
const sectionId = randomUUID();
const itemLineId = randomUUID();
const actorId = randomUUID();

const item = mock<IQuotationItem>({
  id: itemLineId,
  catalogueItemId: itemId,
  sku: 'UNIT-1',
  quantity: '2',
  description: 'Unit',
});
const section = mock<IQuotationSectionDocument>({
  id: sectionId,
  title: 'Cooling',
  items: [item],
});
const quotation = mock<IQuotationDocument>({
  id: quoteId,
  projectId,
  status: QUOTATION_STATUS.APPROVED,
  version: 1,
  number: 'Q-1',
  sections: [section],
});
const material = (
  basis: (typeof MATERIAL_BASIS)[keyof typeof MATERIAL_BASIS],
  quantityPerItem: string | null,
): IMaterialBreakdownLine => ({
  materialId,
  code: 'MAT-1',
  name: 'Bracket',
  category: 'Mounting',
  specification: null,
  unit: 'unit',
  status: MATERIAL_STATUS.ACTIVE,
  basis,
  quantityPerItem,
  notes: '',
  displayOrder: 0,
  unitCost: '12.5000',
});

describe('ProjectBoqService', () => {
  const repository = mock<ProjectBoqRepository>();
  const projects = mock<ProjectService>();
  const quotations = mock<QuotationService>();
  const materials = mock<MaterialService>();
  const breakdowns = mock<CatalogueMaterialService>();
  const transactions = mock<DatabaseTransactionService>();
  const service = new ProjectBoqService(
    repository,
    projects,
    quotations,
    materials,
    breakdowns,
    transactions,
  );
  const transaction = mock<Transaction>();

  beforeEach(() => {
    jest.resetAllMocks();
    repository.find.mockResolvedValue(null);
    repository.activePurchaseLedger.mockResolvedValue({
      lines: [],
      corrections: [],
    });
    quotations.document.mockResolvedValue(quotation);
    breakdowns.getCurrent.mockResolvedValue({
      catalogueItemId: itemId,
      revision: 1,
      lines: [material(MATERIAL_BASIS.FIXED, '3')],
    });
    transactions.run.mockImplementation((work) => work(transaction));
  });

  it('lists named documents with independent estimates from their own lines', async () => {
    const first = mock<ProjectBoq>({
      id: randomUUID(),
      name: 'קומה א',
      projectId,
    });
    const second = mock<ProjectBoq>({
      id: randomUUID(),
      name: 'קומה ב',
      projectId,
    });
    first.createdById = actorId;
    second.createdById = randomUUID();
    repository.list.mockResolvedValue([first, second]);
    repository.userNames.mockResolvedValue(new Map([[actorId, 'דנה כהן']]));
    repository.lines.mockImplementation((documentId) =>
      Promise.resolve([
        mock<ProjectBoqLine>({
          requiredQuantity: documentId === first.id ? '2' : '3',
          estimatedUnitCost: '12.5',
          sourceSnapshot: {},
        }),
      ]),
    );
    expect(await service.list(projectId)).toEqual([
      expect.objectContaining({
        id: first.id,
        name: first.name,
        lineCount: 1,
        estimatedTotal: '25.0000',
        createdByName: 'דנה כהן',
      }),
      expect.objectContaining({
        id: second.id,
        name: second.name,
        lineCount: 1,
        estimatedTotal: '37.5000',
        createdByName: null,
      }),
    ]);
    expect(jest.spyOn(projects, 'getById')).toHaveBeenCalledWith(projectId);
  });

  it('returns an empty document list without creating a document', async () => {
    repository.list.mockResolvedValue([]);
    expect(await service.list(projectId)).toEqual([]);
    expect(jest.spyOn(repository, 'create')).not.toHaveBeenCalled();
  });

  it('requires review for a fractional count and preserves fractional lengths', async () => {
    breakdowns.getCurrent.mockResolvedValue({
      catalogueItemId: itemId,
      revision: 2,
      lines: [
        material(MATERIAL_BASIS.FIXED, '0.50005'),
        { ...material(MATERIAL_BASIS.FIXED, '2.50025'), unit: 'm' },
      ],
    });
    const preview = await service.preview(projectId, quoteId);
    expect(preview.lines).toMatchObject([
      {
        proposedQuantity: '1.00010000',
        requiredQuantity: null,
        reviewState: PROJECT_BOQ_REVIEW.PENDING,
      },
      { proposedQuantity: '5.00050000', requiredQuantity: '5.00050000' },
    ]);
  });

  it('multiplies fixed quantities by quotation quantity and leaves measured quantities unresolved', async () => {
    const fixed = await service.preview(projectId, quoteId);
    expect(fixed.lines).toHaveLength(1);
    expect(fixed.lines[0]).toMatchObject({
      proposedQuantity: '6.00000000',
      requiredQuantity: '6.00000000',
      reviewState: PROJECT_BOQ_REVIEW.CONFIRMED,
    });
    breakdowns.getCurrent.mockResolvedValue({
      catalogueItemId: itemId,
      revision: 2,
      lines: [material(MATERIAL_BASIS.PROJECT_MEASUREMENT, null)],
    });
    const measured = await service.preview(projectId, quoteId);
    expect(measured.lines[0]).toMatchObject({
      proposedQuantity: null,
      requiredQuantity: null,
      reviewState: PROJECT_BOQ_REVIEW.PENDING,
    });
  });

  it('rejects a quotation belonging to another project', async () => {
    quotations.document.mockResolvedValue(
      mock<IQuotationDocument>({ ...quotation, projectId: randomUUID() }),
    );
    await expect(service.preview(projectId, quoteId)).rejects.toThrow(
      'יש לבחור הצעה מאושרת המקושרת ישירות לתיק',
    );
  });

  it('invalidates a preview when a material name changes without a quantity change', async () => {
    const preview = await service.preview(projectId, quoteId);
    breakdowns.getCurrent.mockResolvedValue({
      catalogueItemId: itemId,
      revision: 1,
      lines: [
        { ...material(MATERIAL_BASIS.FIXED, '3'), name: 'New bracket name' },
      ],
    });
    const changed = await service.preview(projectId, quoteId);
    expect(changed.fingerprint).not.toBe(preview.fingerprint);
  });

  it('returns a formerly fixed line to pending when the material becomes conditional', async () => {
    const boq = mock<ProjectBoq>({ id: randomUUID(), projectId, revision: 1 });
    const sourceKey = `${sectionId}:${itemLineId}:${materialId}`;
    const old = mock<ProjectBoqLine>({
      id: randomUUID(),
      sourceKey,
      materialId,
      systemTitle: 'Cooling',
      componentTitle: 'Unit',
      materialCode: 'MAT-1',
      materialName: 'Bracket',
      materialCategory: 'Mounting',
      materialSpecification: null,
      materialUnit: 'unit',
      sourceBasis: MATERIAL_BASIS.FIXED,
      proposedQuantity: '6.00000000',
      requiredQuantity: '6.00000000',
      quantityOverridden: false,
      estimatedUnitCost: null,
      reviewState: PROJECT_BOQ_REVIEW.CONFIRMED,
      notes: '',
      sourceSnapshot: { materialStatus: MATERIAL_STATUS.ACTIVE },
      displayOrder: 0,
    });
    repository.find.mockResolvedValue(boq);
    repository.lines.mockResolvedValue([old]);
    breakdowns.getCurrent.mockResolvedValue({
      catalogueItemId: itemId,
      revision: 2,
      lines: [material(MATERIAL_BASIS.CONDITIONAL, '3')],
    });
    const preview = await service.preview(projectId, quoteId);
    expect(preview.changed).toContain(sourceKey);
    expect(preview.lines[0]).toMatchObject({
      requiredQuantity: null,
      reviewState: PROJECT_BOQ_REVIEW.PENDING,
    });
  });

  it('rejects a stale generation revision before writing', async () => {
    repository.find.mockResolvedValue(mock<ProjectBoq>({ revision: 2 }));
    await expect(
      service.generate(
        projectId,
        {
          quotationId: quoteId,
          quotationVersion: 1,
          expectedRevision: 1,
          previewFingerprint: '0'.repeat(64),
        },
        actorId,
      ),
    ).rejects.toThrow('כתב הרכש השתנה');
    expect(repository.replaceLines.mock.calls).toHaveLength(0);
  });

  it('keeps fixed quantities automatic when only estimated cost changes', async () => {
    const boq = mock<ProjectBoq>({
      id: randomUUID(),
      projectId,
      revision: 1,
      sourceQuotationId: quoteId,
      sourceQuotationVersion: 1,
      updatedAt: new Date(),
    });
    const line = mock<ProjectBoqLine>({
      id: randomUUID(),
      boqId: boq.id,
      materialId,
      sourceKey: 'key',
      systemTitle: 'Cooling',
      componentTitle: 'Unit',
      materialCode: 'MAT-1',
      materialName: 'Bracket',
      materialCategory: 'Mounting',
      materialSpecification: null,
      materialUnit: 'unit',
      sourceBasis: MATERIAL_BASIS.FIXED,
      proposedQuantity: '6.00000000',
      requiredQuantity: '6.00000000',
      quantityOverridden: false,
      estimatedUnitCost: null,
      reviewState: PROJECT_BOQ_REVIEW.CONFIRMED,
      notes: '',
      sourceSnapshot: {},
      displayOrder: 0,
    });
    repository.find.mockResolvedValue(boq);
    repository.lines.mockResolvedValue([line]);
    await service.updateLine(
      projectId,
      line.id,
      {
        expectedRevision: 1,
        requiredQuantity: '6.00000000',
        estimatedUnitCost: '100',
        reviewState: PROJECT_BOQ_REVIEW.CONFIRMED,
        notes: '',
      },
      actorId,
    );
    expect(repository.updateLine.mock.calls[0]).toEqual([
      line,
      expect.objectContaining({
        quantityOverridden: false,
        estimatedUnitCost: '100',
      }),
      transaction,
    ]);
  });

  it('rejects reducing a BOQ line below an active purchasing hold', async () => {
    const boq = mock<ProjectBoq>({ id: randomUUID(), projectId, revision: 1 });
    const line = mock<ProjectBoqLine>({
      id: randomUUID(),
      sourceKey: 'material:one',
      materialUnit: 'm',
      requiredQuantity: '10',
      reviewState: PROJECT_BOQ_REVIEW.CONFIRMED,
      estimatedUnitCost: null,
      notes: '',
      sourceSnapshot: {},
    });
    repository.find.mockResolvedValue(boq);
    repository.lines.mockResolvedValue([line]);
    repository.activePurchaseLedger.mockResolvedValue({
      lines: [
        mock<PurchaseRecordLine>({
          id: randomUUID(),
          boqSourceKey: 'material:one',
          materialUnit: 'm',
          quantity: '7',
        }),
      ],
      corrections: [],
    });
    await expect(
      service.updateLine(
        projectId,
        line.id,
        {
          expectedRevision: 1,
          requiredQuantity: '6',
          estimatedUnitCost: null,
          reviewState: PROJECT_BOQ_REVIEW.CONFIRMED,
          notes: '',
        },
        actorId,
      ),
    ).rejects.toThrow('הכמות החדשה קטנה');
    expect(repository.updateLine.mock.calls).toHaveLength(0);
  });
  describe('replaceLines', () => {
    const activeMaterial = mock<Material>({
      id: materialId,
      code: 'MAT-1',
      name: 'Bracket',
      category: 'Mounting',
      specification: null,
      unit: 'unit',
      status: MATERIAL_STATUS.ACTIVE,
    });
    const draft = {
      id: null,
      materialId,
      systemTitle: ' Cooling ',
      componentTitle: 'Unit',
      requiredQuantity: '4',
      estimatedUnitCost: '12.5',
      notes: '',
    };

    beforeEach(() => {
      materials.get.mockResolvedValue(activeMaterial);
      repository.lines.mockResolvedValue([]);
    });

    it('rejects a fractional equipment count when replacing draft lines', async () => {
      await expect(
        service.replaceLines(
          projectId,
          {
            expectedRevision: 0,
            lines: [{ ...draft, requiredQuantity: '1.0001' }],
          },
          actorId,
        ),
      ).rejects.toThrow('מספר שלם');
      expect(repository.replaceLines).not.toHaveBeenCalled();
    });

    it('creates the document and saves new lines as confirmed manual lines', async () => {
      const boq = mock<ProjectBoq>({ id: randomUUID(), revision: 0 });
      repository.create.mockResolvedValue(boq);
      await service.replaceLines(
        projectId,
        { expectedRevision: 0, lines: [draft] },
        actorId,
      );
      const [, saved] = repository.replaceLines.mock.calls[0];
      expect(saved).toEqual([
        expect.objectContaining({
          materialId,
          systemTitle: 'Cooling',
          requiredQuantity: '4',
          estimatedUnitCost: '12.5',
          sourceBasis: 'manual',
          reviewState: PROJECT_BOQ_REVIEW.CONFIRMED,
        }),
      ]);
      expect(saved).toEqual([
        expect.objectContaining({ sourceKey: expect.any(String) as string }),
      ]);
      expect(JSON.stringify(saved)).toContain('"sourceKey":"manual:');
      expect(repository.update.mock.calls[0][1]).toEqual(
        expect.objectContaining({ revision: 1, updatedById: actorId }),
      );
    });

    it('keeps the source key of an existing line so purchase records stay linked', async () => {
      const boq = mock<ProjectBoq>({ id: randomUUID(), revision: 2 });
      const existing = mock<ProjectBoqLine>({
        id: randomUUID(),
        materialId,
        sourceKey: 'quote:line:material',
        materialUnit: 'unit',
        requiredQuantity: '4',
        estimatedUnitCost: null,
        quantityOverridden: false,
        sourceSnapshot: {},
      });
      repository.find.mockResolvedValue(boq);
      repository.lines.mockResolvedValue([existing]);
      await service.replaceLines(
        projectId,
        { expectedRevision: 2, lines: [{ ...draft, id: existing.id }] },
        actorId,
      );
      const [, saved] = repository.replaceLines.mock.calls[0];
      expect(saved).toEqual([
        expect.objectContaining({
          id: existing.id,
          sourceKey: 'quote:line:material',
          quantityOverridden: false,
        }),
      ]);
    });

    it('rejects a stale revision', async () => {
      repository.find.mockResolvedValue(
        mock<ProjectBoq>({ id: randomUUID(), revision: 3 }),
      );
      await expect(
        service.replaceLines(
          projectId,
          { expectedRevision: 2, lines: [draft] },
          actorId,
        ),
      ).rejects.toThrow('כתב הרכש השתנה');
    });

    it('rejects inactive materials on new lines', async () => {
      materials.get.mockResolvedValue(
        mock<Material>({ ...activeMaterial, status: MATERIAL_STATUS.INACTIVE }),
      );
      await expect(
        service.replaceLines(
          projectId,
          { expectedRevision: 0, lines: [draft] },
          actorId,
        ),
      ).rejects.toThrow('אפשר להוסיף רק חומר מאושר ופעיל');
    });
  });

  describe('create and remove', () => {
    it('creates an empty purchase bill once', async () => {
      repository.create.mockResolvedValue(
        mock<ProjectBoq>({ id: randomUUID(), revision: 0 }),
      );
      await service.create(projectId, actorId);
      expect(repository.create.mock.calls).toHaveLength(1);
    });

    it('returns the existing purchase bill instead of creating another', async () => {
      repository.find.mockResolvedValue(
        mock<ProjectBoq>({ id: randomUUID(), revision: 2 }),
      );
      repository.lines.mockResolvedValue([]);
      await service.create(projectId, actorId);
      expect(repository.create.mock.calls).toHaveLength(0);
    });

    it('soft deletes a purchase bill without active purchase records', async () => {
      const boq = mock<ProjectBoq>({ id: randomUUID(), revision: 2 });
      repository.find.mockResolvedValue(boq);
      await service.remove(projectId, actorId);
      expect(repository.softDelete.mock.calls[0][0]).toBe(boq);
    });

    it('refuses to delete while purchase requests or orders are active', async () => {
      repository.find.mockResolvedValue(
        mock<ProjectBoq>({ id: randomUUID(), revision: 2 }),
      );
      repository.activePurchaseLedger.mockResolvedValue({
        lines: [mock<PurchaseRecordLine>()],
        corrections: [],
      });
      await expect(service.remove(projectId, actorId)).rejects.toThrow(
        'אי אפשר למחוק כתב רכש',
      );
      expect(repository.softDelete.mock.calls).toHaveLength(0);
    });

    it('reports a missing purchase bill', async () => {
      await expect(service.remove(projectId, actorId)).rejects.toThrow(
        'כתב רכש לא נמצא',
      );
    });
  });
});
