import type {
  IEstimateRecord,
  IEstimateReviewSnapshot,
} from './interfaces/engineering-estimate.interface';

import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { mock } from 'jest-mock-extended';
import { readFile } from 'node:fs/promises';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectService } from '@Modules/project/project.service';
import { EstimateApprovalService } from './estimate-approval.service';
import { EngineeringEstimateService } from './engineering-estimate.service';
import { QuotationRepository } from '@Modules/quotation/quotation.repository';
import type { IProject } from '@Modules/project/interfaces/project.interface';
import { EngineeringEstimateRepository } from './engineering-estimate.repository';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import { TaskQuotationFixture } from '@Modules/quotation/testing/task-quotation.fixture';
import { ArchitectQuotationService } from '@Modules/quotation/architect-quotation.service';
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
beforeAll(async () => {
  await fixture.start();
  // Estimate revisions are mocked except for the quotation repository lookup.
  await fixture
    .database()
    .query('CREATE TABLE engineering_estimate_revisions (quotation_id uuid)');
  await fixture
    .database()
    .query(
      await readFile(
        resolve(
          process.cwd(),
          'migrations/20261203141422_building_architect_quotation.sql',
        ),
        'utf8',
      ),
    );
}, 30000);
beforeEach(async () => {
  await fixture
    .database()
    .query(
      'TRUNCATE engineering_estimate_revisions, building_architect_quotations, task_quotation_links, quotation_projects, quotation_items, quotation_sections, quotations',
    );
});
afterAll(() => fixture.close());

it('rejects an approved snapshot without a project even when the caller supplies a customer', async () => {
  const { repository, service } = conversion(null);
  await expect(
    service.createQuotation({ actor, id }, { version, customerId }),
  ).rejects.toMatchObject({ status: 400 });
  expect(repository.linkQuotation.mock.calls).toHaveLength(0);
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
  expect(repository.linkQuotation.mock.calls[0]).toEqual([
    id,
    version,
    quotationId,
    expect.anything(),
  ]);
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
  repository.linkQuotation.mockImplementation((_id, _version, quotationId) => {
    repository.revision.mockResolvedValue({
      status: 'approved',
      version,
      snapshot,
      quotationId,
      quotationUnavailable: false,
    });
    return Promise.resolve();
  });

  const drive = mock<ProjectDriveService>();
  drive.isArchitectUploadFolder.mockResolvedValue(true);
  const tx = new DatabaseTransactionService(fixture.database());
  const uploads = new ArchitectQuotationService(
    drive,
    projects,
    fixture.service(),
    new QuotationRepository(),
    tx,
  );
  const upload = {
    projectId,
    actor: {
      ...actor,
      permissions: actor.permissions
        .filter((permission) => permission !== 'quotations.create')
        .concat(
          PERMISSIONS.DRIVE_UPLOAD,
          PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
        ),
    },
    folderId: 'architect-folder',
    files: [
      {
        id: 'pdf-one',
        name: 'תוכנית.pdf',
        isFolder: false,
        mimeType: 'application/pdf',
        size: 10,
        modifiedTime: null,
        webViewLink: null,
      },
    ],
  };
  await uploads.createForArchitectUpload(upload);
  await uploads.createForArchitectUpload(upload);
  const first = await tx.run((transaction) =>
    new QuotationRepository().architectDraft(projectId, transaction),
  );
  expect(first).toEqual(expect.any(String));
  expect(await fixture.service().getById(first as string)).toMatchObject({
    customerId,
    projectId,
    status: 'draft',
    sections: [],
  });

  await service.approve({ id, actor }, version);
  await service.approve({ id, actor }, version);
  const linked = await service.createQuotation({ id, actor }, { version });
  expect(linked.quotationId).toBe(first);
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
  expect(repository.linkQuotation.mock.calls).toHaveLength(1);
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
  expect(repository.approve.mock.calls).toHaveLength(1);
  expect(repository.linkQuotation.mock.calls).toHaveLength(0);
});
