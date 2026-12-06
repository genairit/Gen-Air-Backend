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
import { TaskQuotationFixture } from '@Modules/quotation/testing/task-quotation.fixture';
import type { IProjectType } from '@Modules/project-type/interfaces/project-type.interface';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const fixture = new TaskQuotationFixture();
const { actor, projectId, customerId } = fixture;
const id = randomUUID();
const version = 1;
const conversion = (savedProjectId: string | null) => {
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
    fixture.service(),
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

it.each([
  ['building', true, 'private_client'],
  ['commercial', false, 'company'],
])(
  'approves a %s estimate without creating or overwriting a quotation',
  async (_label, building, fieldSet) => {
    const typeId = randomUUID();
    const db = fixture.database();
    await db.query(
      'INSERT INTO project_types(id,can_have_apartments,detail_field_set) VALUES ($typeId,$building,$fieldSet)',
      { bind: { typeId, building, fieldSet } },
    );
    await db.query(
      'UPDATE projects SET project_type_id=$typeId WHERE id=$projectId',
      { bind: { typeId, projectId } },
    );
    try {
      const { repository, service } = conversion(projectId);
      await service.approve({ id, actor }, version);
      expect(repository.approve.mock.calls).toHaveLength(1);
      expect(repository.linkQuotation.mock.calls).toHaveLength(0);
      expect((await db.query('SELECT id FROM quotations'))[0]).toEqual([]);
      const fromEstimate = await service.createQuotation(
        { id, actor },
        { version },
      );
      expect(repository.linkQuotation.mock.calls[0]).toEqual([
        id,
        version,
        fromEstimate.quotationId,
        expect.anything(),
      ]);
      const quotations = fixture.service();
      const manual = await quotations.create({ projectId, customerId }, actor);
      expect(manual.id).not.toBe(fromEstimate.quotationId);
      expect(
        (await fixture.links().read(fixture.taskId, actor)).canCreate,
      ).toBe(true);
      const fromTask = await quotations.createForTask(fixture.taskId, actor);
      expect(fromTask.created).toBe(true);
      const automaticId = await db.transaction((tx) =>
        quotations.createDraft({ projectId, customerId }, actor, tx),
      );
      expect(
        new Set([
          automaticId,
          fromTask.quotationId,
          manual.id,
          fromEstimate.quotationId,
        ]).size,
      ).toBe(4);
      await expect(
        quotations.clone(
          automaticId,
          { sourceVersion: 1, targetBrand: 'other', mappings: [] },
          actor,
        ),
      ).rejects.toMatchObject({ status: 409 });
      const existing = await quotations.getById(automaticId);
      expect(existing.primaryProject?.automaticQuotation).toBe(true);
      const apartmentId = randomUUID();
      await db.query(
        'INSERT INTO projects(id,customer_id,parent_project_id,project_type_id) VALUES ($apartmentId,$customerId,$projectId,$typeId)',
        { bind: { apartmentId, customerId, projectId, typeId } },
      );
      expect(
        (await quotations.create({ projectId: apartmentId, customerId }, actor))
          .projectId,
      ).toBe(apartmentId);
    } finally {
      await db.query(
        'UPDATE projects SET project_type_id=NULL WHERE project_type_id=$typeId',
        { bind: { typeId } },
      );
    }
  },
);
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
