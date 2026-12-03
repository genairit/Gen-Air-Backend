import type {
  IEstimateRecord,
  IEstimateReviewSnapshot,
} from './interfaces/engineering-estimate.interface';

import { randomUUID } from 'node:crypto';
import { mock } from 'jest-mock-extended';
import { ProjectService } from '@Modules/project/project.service';
import { EstimateApprovalService } from './estimate-approval.service';
import { EngineeringEstimateService } from './engineering-estimate.service';
import type { IProject } from '@Modules/project/interfaces/project.interface';
import { EngineeringEstimateRepository } from './engineering-estimate.repository';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import { TaskQuotationFixture } from '@Modules/quotation/testing/task-quotation.fixture';
import type { IProjectType } from '@Modules/project-type/interfaces/project-type.interface';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const fixture = new TaskQuotationFixture();
const { actor, projectId, customerId } = fixture;
const id = randomUUID();
const version = 1;
const conversion = (
  savedProjectId: string | null,
  catalogue?: CatalogueItemService,
) => {
  const estimates = mock<EngineeringEstimateService>();
  const repository = mock<EngineeringEstimateRepository>();
  const projects = mock<ProjectService>();
  estimates.lockVersion.mockResolvedValue(
    mock<IEstimateRecord>({ id, version }),
  );
  repository.revision.mockResolvedValue({
    version,
    status: 'approved',
    quotationId: null,
    quotationUnavailable: false,
    snapshot: mock<IEstimateReviewSnapshot>({
      projectId: savedProjectId,
      customerId,
      lines: [],
    }),
  });
  projects.quotationContext.mockResolvedValue({ id: projectId, customerId });
  const service = new EstimateApprovalService(
    repository,
    estimates,
    new DatabaseTransactionService(fixture.database()),
    mock(),
    mock(),
    projects,
    mock(),
    fixture.service(catalogue),
  );
  return { repository, service, projects };
};
beforeAll(() => fixture.start(), 30000);
beforeEach(() => fixture.reset());
afterAll(() => fixture.close());

it('rejects an approved snapshot without a project even when the caller supplies a customer', async () => {
  const { repository, service } = conversion(null);
  await expect(
    service.createQuotation({ actor, id }, { version, customerId }),
  ).rejects.toMatchObject({ status: 400 });
  expect(repository.linkQuotation).not.toHaveBeenCalled();
  expect(
    (await fixture.database().query('SELECT id FROM quotations'))[0],
  ).toEqual([]);
});
it('creates the linked draft for the project customer recorded on the approved snapshot', async () => {
  const { repository, service } = conversion(projectId);
  const { quotationId } = await service.createQuotation(
    { actor, id },
    { version, customerId: randomUUID() },
  );
  expect(await fixture.service().getById(quotationId)).toMatchObject({
    customerId,
    projectId,
    status: 'draft',
  });
  expect(repository.linkQuotation).toHaveBeenCalledWith(
    id,
    version,
    quotationId,
    expect.anything(),
  );
});
it('rolls the draft and its primary link back if linking the approved estimate revision fails', async () => {
  const { repository, service } = conversion(projectId);
  repository.linkQuotation.mockRejectedValue(new Error('Revision link failed'));
  await expect(
    service.createQuotation({ actor, id }, { version }),
  ).rejects.toThrow('Revision link failed');
  expect(
    (await fixture.database().query('SELECT id FROM quotations'))[0],
  ).toEqual([]);
  expect(
    (
      await fixture
        .database()
        .query('SELECT quotation_id FROM quotation_projects')
    )[0],
  ).toEqual([]);
});

it('creates exactly one draft on approving a residential building estimate with documents', async () => {
  const catalogue = mock<CatalogueItemService>();
  const catalogueItemId = randomUUID();
  catalogue.getByIds.mockResolvedValue([
    {
      id: catalogueItemId,
      sku: 'QA-ARCHITECT-001',
      description: 'התקנת מפזר אוויר',
      price: '90.0000',
      unit: 'יחידה',
      brand: '',
      status: 'active',
      systemType: 'general',
      equipmentTypes: [],
      equipmentRole: 'other',
      preference: '',
      capacityBtu: null,
      includesRemote: false,
      includesThermostat: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    },
  ]);
  const { repository, service, projects } = conversion(projectId, catalogue);

  const snapshot = mock<IEstimateReviewSnapshot>({
    projectId,
    customerId,
    lines: [
      {
        sku: 'QA-ARCHITECT-001',
        description: 'התקנת מפזר אוויר',
        catalogueItemId,
        source: 'manual',
        areaId: randomUUID(),
        areaName: 'דירה טיפוסית',
        quantity: '4.0000',
        unit: 'יחידה',
        unitPrice: '95.0000',
        total: '380.00',
        provenance: null,
      },
    ],
    planIds: [randomUUID()],
  });
  projects.quotationSnapshot.mockResolvedValue(
    mock<IProject>({
      id: projectId,
      customerId,
      parentProjectId: null,
      projectType: mock<IProjectType>({ canHaveApartments: true }),
    }),
  );
  repository.revision.mockResolvedValue({
    status: 'sketch',
    version,
    snapshot,
    quotationId: null,
    quotationUnavailable: false,
  });
  repository.linkQuotation.mockImplementation(
    async (_id, _version, quotationId) => {
      repository.revision.mockResolvedValue({
        status: 'approved',
        version,
        snapshot,
        quotationId,
        quotationUnavailable: false,
      });
    },
  );

  await service.approve({ id, actor }, version);
  await service.approve({ id, actor }, version);
  const linked = await service.createQuotation({ id, actor }, { version });
  expect(await fixture.service().getById(linked.quotationId)).toMatchObject({
    customerId,
    projectId,
    status: 'draft',
    sections: [
      {
        title: 'דירה טיפוסית',
        items: [
          expect.objectContaining({
            catalogueItemId,
            quantity: '4.0000',
            quotedPrice: '95.0000',
          }),
        ],
      },
    ],
  });
  expect(repository.linkQuotation).toHaveBeenCalledTimes(1);
  expect(
    (await fixture.database().query('SELECT id FROM quotations'))[0],
  ).toEqual([{ id: linked.quotationId }]);
});

it('keeps the manual quotation flow for an apartment estimate', async () => {
  const { repository, service, projects } = conversion(projectId);
  projects.quotationSnapshot.mockResolvedValue(
    mock<IProject>({
      id: projectId,
      customerId,
      parentProjectId: randomUUID(),
      projectType: mock<IProjectType>({ canHaveApartments: true }),
    }),
  );
  repository.revision.mockResolvedValue({
    status: 'sketch',
    version,
    snapshot: mock<IEstimateReviewSnapshot>({
      projectId,
      customerId,
      planIds: [randomUUID()],
    }),
    quotationId: null,
    quotationUnavailable: false,
  });
  await service.approve({ id, actor }, version);
  expect(repository.approve).toHaveBeenCalledTimes(1);
  expect(repository.linkQuotation).not.toHaveBeenCalled();
});
