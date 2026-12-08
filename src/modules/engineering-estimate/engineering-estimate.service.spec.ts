import {
  ESTIMATE_SCOPE,
  ESTIMATE_SETUP_STEP,
} from './constants/engineering-estimate.constant';

import type {
  IEstimateRecord,
  IEstimateListRow,
} from './interfaces/engineering-estimate.interface';

import 'reflect-metadata';
import { Transaction } from 'sequelize';
import { randomUUID } from 'node:crypto';
import { mock } from 'jest-mock-extended';
import { ValidationPipe } from '@nestjs/common';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectService } from '@Modules/project/project.service';
import { EstimatePricingService } from './estimate-pricing.service';
import { EngineeringEstimateService } from './engineering-estimate.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import type { IProject } from '@Modules/project/interfaces/project.interface';
import { UpdateEngineeringEstimateDto } from './dto/engineering-estimate.dto';
import { EngineeringEstimateRepository } from './engineering-estimate.repository';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

interface IUpdateScenario {
  name: string;
  body: object;
  copiedPlans: boolean;
  target: string | null;
}

const setup = (projectId: string | null, copiedPlans: boolean) => {
  const transaction = mock<Transaction>();
  const repository = mock<EngineeringEstimateRepository>();
  const projects = mock<ProjectService>();
  const transactions = mock<DatabaseTransactionService>();
  const pricing = mock<EstimatePricingService>();
  const actor = mock<IAuthorizedUser>({
    id: randomUUID(),
    permissions: [
      PERMISSIONS.ENGINEERING_ESTIMATES_READ,
      PERMISSIONS.PROJECTS_READ,
    ],
  });
  const record: IEstimateRecord = {
    id: randomUUID(),
    name: 'טיוטה',
    version: 1,
    projectId,
    createdById: actor.id,
    updatedAt: new Date(),
    scope: ESTIMATE_SCOPE.HVAC,
    setupStep: ESTIMATE_SETUP_STEP.PROJECT,
    areas: [],
    questions: [],
  };
  transactions.run.mockImplementation((work): ReturnType<typeof work> =>
    work(transaction),
  );
  repository.find.mockResolvedValue(record);
  repository.hasCopiedPlans.mockResolvedValue(copiedPlans);
  pricing.calculate.mockResolvedValue([]);
  projects.quotationSnapshot.mockResolvedValue(
    mock<IProject>({
      parentProjectId: null,
      projectType: { canHaveApartments: false, detailFieldSet: 'company' },
    }),
  );
  const service = new EngineeringEstimateService(
    repository,
    transactions,
    projects,
    mock<ProjectDriveService>(),
    pricing,
  );
  repository.plans.mockResolvedValue([]);
  return {
    actor,
    record,
    repository,
    service,
    pricing,
    projects,
    transaction,
  };
};

describe('Engineer estimate project link patch', (): void => {
  const projectId = randomUUID();
  const newProject = randomUUID();
  const scenarios: IUpdateScenario[] = [
    {
      name: 'preserves an omitted link even with copied plans',
      body: { name: 'טיוטה מעודכנת' },
      copiedPlans: true,
      target: projectId,
    },
    {
      name: 'changes an explicit UUID link when no plans were copied',
      body: { projectId: newProject },
      copiedPlans: false,
      target: newProject,
    },
  ];

  it('cannot detach a linked bill from every project', async (): Promise<void> => {
    const { actor, record, repository, service } = setup(projectId, false);
    await expect(
      service.update(
        { id: record.id, actor },
        { version: record.version, projectId: null },
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(repository.update.mock.calls).toHaveLength(0);
  });

  it('can assign an unlinked legacy bill to its confirmed project', async (): Promise<void> => {
    const { actor, record, repository, service } = setup(null, false);
    await service.update(
      { id: record.id, actor },
      { version: record.version, projectId },
    );
    expect(repository.update.mock.calls[0]?.[0].projectId).toBe(projectId);
  });

  it.each(scenarios)(
    '$name',
    async ({ body, copiedPlans, target }): Promise<void> => {
      const { actor, record, repository, service } = setup(
        projectId,
        copiedPlans,
      );
      const transformed: unknown = await pipe.transform(
        { version: record.version, ...body },
        {
          type: 'body',
          metatype: UpdateEngineeringEstimateDto,
        },
      );
      if (!(transformed instanceof UpdateEngineeringEstimateDto)) {
        throw new Error('Expected a real transformed Nest request DTO');
      }

      await service.update({ id: record.id, actor }, transformed);
      expect(repository.update.mock.calls[0]?.[0].projectId).toBe(target);
      expect(repository.hasCopiedPlans.mock.calls).toHaveLength(
        target === projectId ? 0 : 1,
      );
    },
  );
});

describe('Estimate draft calculation and creation', (): void => {
  const area = {
    id: randomUUID(),
    name: 'דירה',
    repeatCount: 3,
    lines: [{ id: randomUUID(), catalogueItemId: randomUUID(), quantity: '2' }],
  };

  it('returns calculated quantities and prices without writing an estimate', async (): Promise<void> => {
    const { service, repository, pricing, transaction } = setup(
      randomUUID(),
      false,
    );
    const lines = [
      {
        sku: 'AC',
        unit: 'יחידה',
        areaId: area.id,
        areaName: area.name,
        quantity: '6',
        description: 'מזגן',
        total: '600.00',
        unitPrice: '100.00',
        provenance: null,
        catalogueItemId: area.lines[0].catalogueItemId,
        source: 'manual' as const,
      },
    ];
    pricing.calculate.mockResolvedValue(lines);
    await expect(
      service.preview({ scope: ESTIMATE_SCOPE.HVAC, areas: [area] }),
    ).resolves.toEqual({ lines, subtotal: '600.00' });
    expect(pricing.calculate.mock.calls).toContainEqual([
      [area],
      ESTIMATE_SCOPE.HVAC,
      transaction,
    ]);
    expect(repository.insert.mock.calls).toHaveLength(0);
    expect(repository.update.mock.calls).toHaveLength(0);
  });

  it('stores the populated first draft as version one in the pricing transaction', async (): Promise<void> => {
    const { actor, service, repository, pricing, transaction } = setup(
      randomUUID(),
      false,
    );
    const created = await service.create(
      { name: ' כתב כמויות ', scope: ESTIMATE_SCOPE.HVAC, areas: [area] },
      actor,
    );
    expect(repository.insert.mock.calls[0]).toEqual([
      expect.objectContaining({
        name: 'כתב כמויות',
        version: 1,
        areas: [area],
        scope: ESTIMATE_SCOPE.HVAC,
      }),
      transaction,
    ]);
    expect(pricing.calculate.mock.invocationCallOrder[0]).toBeLessThan(
      repository.insert.mock.invocationCallOrder[0],
    );
    expect(created.areas).toEqual([area]);
    expect(repository.update.mock.calls).toHaveLength(0);
  });

  it('preserves name-only creation', async (): Promise<void> => {
    const { actor, service, repository, transaction } = setup(
      randomUUID(),
      false,
    );
    await service.create({ name: 'טיוטה' }, actor);
    expect(repository.insert.mock.calls[0]).toEqual([
      expect.objectContaining({
        version: 1,
        areas: [],
        scope: ESTIMATE_SCOPE.HVAC,
      }),
      transaction,
    ]);
  });

  it('does not insert when calculation fails', async (): Promise<void> => {
    const { actor, service, repository, pricing } = setup(randomUUID(), false);
    pricing.calculate.mockRejectedValue(new Error('Catalogue unavailable'));
    await expect(
      service.create({ name: 'טיוטה', areas: [area] }, actor),
    ).rejects.toThrow('Catalogue unavailable');
    expect(repository.insert.mock.calls).toHaveLength(0);
  });

  it('rejects duplicate row identities in both preview and create', async (): Promise<void> => {
    const { actor, service, repository, pricing } = setup(randomUUID(), false);
    const areas = [area, { ...area, id: randomUUID() }];
    await expect(
      service.preview({ scope: ESTIMATE_SCOPE.HVAC, areas }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.create({ name: 'טיוטה', areas }, actor),
    ).rejects.toMatchObject({ status: 400 });
    expect(pricing.calculate.mock.calls).toHaveLength(0);
    expect(repository.insert.mock.calls).toHaveLength(0);
  });
});

describe('Engineering estimate listing amounts', (): void => {
  const row = (overrides: Partial<IEstimateListRow>): IEstimateListRow => ({
    id: randomUUID(),
    name: 'טיוטה',
    updatedAt: new Date(),
    status: 'draft',
    projectId: null,
    projectName: null,
    areas: [],
    scope: ESTIMATE_SCOPE.HVAC,
    createdByName: 'כפיר מור',
    snapshotSubtotal: null,
    ...overrides,
  });

  it('uses the saved snapshot amount and prices drafts live', async (): Promise<void> => {
    const { actor, repository, pricing, service } = setup(null, false);
    repository.list.mockResolvedValue({
      nextCursor: null,
      items: [
        row({ status: 'approved', snapshotSubtotal: '387900.00' }),
        row({}),
      ],
    });
    pricing.calculate.mockResolvedValue([
      { total: '100.00' },
      { total: '25.50' },
    ] as never);

    const page = await service.list(actor, {});

    expect(page.items.map((item) => item.subtotal)).toEqual([
      '387900.00',
      '125.50',
    ]);
    expect(page.items[0]).toMatchObject({ createdByName: 'כפיר מור' });
    expect(pricing.calculate.mock.calls).toHaveLength(1);
  });

  it('keeps the list available when a draft cannot be priced', async (): Promise<void> => {
    const { actor, repository, pricing, service } = setup(null, false);
    repository.list.mockResolvedValue({ nextCursor: null, items: [row({})] });
    pricing.calculate.mockRejectedValue(new Error('Catalogue unavailable'));

    const page = await service.list(actor, {});

    expect(page.items[0].subtotal).toBeNull();
  });
});

describe('estimate launch and preparation', () => {
  it('starts all new estimates at opening even when the request lacks a retry key', async () => {
    const projectId = randomUUID();
    const { actor, repository, service } = setup(projectId, false);
    const result = await service.create(
      { projectId, name: 'כתב כמויות' },
      actor,
    );
    expect(result.preparationStep).toBe(1);
    expect(repository.insert.mock.calls[0][0].preparationStep).toBe(1);
  });
  it('replays a project draft creation without inserting twice', async () => {
    const projectId = randomUUID();
    const { actor, record, repository, service } = setup(projectId, false);
    const result = await service.create(
      { projectId, name: 'כתב כמויות', requestId: record.id },
      actor,
    );
    expect(result.id).toBe(record.id);
    expect(repository.insert.mock.calls).toHaveLength(0);
    await expect(
      service.create(
        { projectId: randomUUID(), name: 'כתב כמויות', requestId: record.id },
        actor,
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('requires approval for release and rejects skipping a preparation step', async () => {
    const { actor, record, repository, service } = setup(randomUUID(), false);
    actor.permissions.push(PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE);
    const request = { id: record.id, actor };
    await expect(
      service.advancePreparation(request, { version: 1, nextStep: 3 }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      service.advancePreparation(request, { version: 1, nextStep: 4 }),
    ).rejects.toMatchObject({ status: 409 });
    await service.advancePreparation(request, { version: 1, nextStep: 2 });
    expect(repository.update.mock.calls[0][0]).toMatchObject({
      preparationStep: 2,
      version: 2,
    });
  });
});

describe('generated estimate edits', () => {
  function generated() {
    const ctx = setup(randomUUID(), false);
    ctx.record.architectDraft = {
      version: 1,
      quotationId: randomUUID(),
      pricing: { lines: [], subtotal: '0.00' },
    };
    ctx.repository.liveGeneratedQuotation.mockResolvedValue(true);
    ctx.repository.update.mockImplementation((record) => {
      ctx.repository.find.mockResolvedValue(record);
      return Promise.resolve();
    });
    return ctx;
  }
  it('retains quoted prices and the originating quote after a metadata edit', async () => {
    const { service, record, actor, pricing } = generated();
    const view = await service.update(
      { id: record.id, actor },
      { version: 1, name: 'renamed' },
    );
    expect(view.quotationId).toBe(record.architectDraft!.quotationId);
    expect(view.quotationUnavailable).toBe(false);
    expect(pricing.calculate.mock.calls).toHaveLength(0);
  });
  it('recalculates scope changes and retains the live quote for navigation', async () => {
    const { service, record, actor, pricing } = generated();
    const view = await service.update(
      { id: record.id, actor },
      { version: 1, scope: 'installation_only' },
    );
    expect(view.quotationId).toBe(record.architectDraft!.quotationId);
    expect(pricing.calculate.mock.calls.length).toBeGreaterThan(0);
  });
  it('hides a deleted quote and allows a fresh revision to clear its stale link', async () => {
    const { service, record, actor, repository } = generated();
    repository.liveGeneratedQuotation.mockResolvedValue(false);
    await expect(service.get({ id: record.id, actor })).resolves.toMatchObject({
      quotationId: null,
      quotationUnavailable: true,
    });
    await expect(
      service.update({ id: record.id, actor }, { version: 1 }),
    ).resolves.toMatchObject({
      quotationId: null,
      quotationUnavailable: false,
    });
  });
});

it('keeps existing estimates intact and reuses the imported draft on request retry', async () => {
  const projectId = randomUUID();
  const { actor, repository, service, pricing } = setup(projectId, false);
  const estimates = new Map<string, IEstimateRecord>();
  repository.find.mockImplementation((id) =>
    Promise.resolve(estimates.get(id) ?? null),
  );
  repository.insert.mockImplementation((record) => {
    estimates.set(record.id, record);
    return Promise.resolve();
  });
  pricing.matchImportedRows.mockImplementation((rows) => Promise.resolve(rows));
  pricing.priceImportedRows.mockResolvedValue([]);
  const extract = jest.fn().mockResolvedValue([
    {
      sku: null,
      description: 'מפזר אוויר',
      unit: 'יחידה',
      quantity: '12',
      filePrice: '100',
      location: 'row 1',
    },
  ]);
  const requestId = randomUUID();
  const first = await service.importBill(
    projectId,
    requestId,
    'א.xlsx',
    actor,
    extract,
  );
  const second = await service.importBill(
    projectId,
    randomUUID(),
    'ב.pdf',
    actor,
    extract,
  );
  const retry = await service.importBill(
    projectId,
    requestId,
    'א.xlsx',
    actor,
    extract,
  );

  expect(first.importedRows?.[0]?.filePrice).toBe('100');
  expect(first.quotationId).toBeNull();
  expect(first.id).not.toBe(second.id);
  expect(retry.id).toBe(first.id);
  expect(repository.insert.mock.calls).toHaveLength(2);
  expect(repository.update.mock.calls).toHaveLength(0);
  expect(extract).toHaveBeenCalledTimes(2);
});

describe('estimates are limited to large projects', () => {
  const smallProjects = [
    {
      name: 'private client',
      project: {
        parentProjectId: null,
        projectType: {
          canHaveApartments: false,
          detailFieldSet: 'private_client',
        },
      },
    },
    {
      name: 'apartment under a building',
      project: {
        parentProjectId: randomUUID(),
        projectType: { canHaveApartments: true, detailFieldSet: 'company' },
      },
    },
  ];

  it.each(smallProjects)('rejects creating for $name', async ({ project }) => {
    const projectId = randomUUID();
    const { actor, repository, service, projects } = setup(projectId, false);
    projects.quotationSnapshot.mockResolvedValue(
      mock<IProject>(project as never),
    );
    await expect(
      service.create({ projectId, name: 'כתב כמויות' }, actor),
    ).rejects.toMatchObject({ status: 400 });
    expect(repository.insert.mock.calls).toHaveLength(0);
  });

  it.each(smallProjects)('rejects importing for $name', async ({ project }) => {
    const projectId = randomUUID();
    const { actor, repository, service, projects } = setup(projectId, false);
    projects.quotationSnapshot.mockResolvedValue(
      mock<IProject>(project as never),
    );
    const extract = jest.fn();
    await expect(
      service.importBill(projectId, randomUUID(), 'א.xlsx', actor, extract),
    ).rejects.toMatchObject({ status: 400 });
    expect(extract).not.toHaveBeenCalled();
    expect(repository.insert.mock.calls).toHaveLength(0);
  });

  it('allows a building and a commercial project', async () => {
    for (const projectType of [
      { canHaveApartments: true, detailFieldSet: 'company' },
      { canHaveApartments: false, detailFieldSet: 'company' },
    ]) {
      const projectId = randomUUID();
      const { actor, service, projects } = setup(projectId, false);
      projects.quotationSnapshot.mockResolvedValue(
        mock<IProject>({ parentProjectId: null, projectType } as never),
      );
      await expect(
        service.create({ projectId, name: 'כתב כמויות' }, actor),
      ).resolves.toMatchObject({ projectId });
    }
  });
});
