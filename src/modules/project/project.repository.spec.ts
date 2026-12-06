import { Project } from './entities/project.entity';
import { ProjectRepository } from './project.repository';
import { User } from '@Modules/user/entities/user.entity';
import { ProjectMember } from '@Modules/project-member/entities/project-member.entity';
import { buildCustomerReferenceInclude } from '@Modules/customer/constants/customer-reference.constant';

const PROJECT_ID = '00000000-0000-4000-8000-000000000002';

describe('project repository detail query', () => {
  afterEach(() => jest.restoreAllMocks());

  it("loads the parent building's customer and current team for apartments", async () => {
    const findByPk = jest
      .spyOn(Project, 'findByPk')
      .mockRejectedValue(new Error('query captured'));

    await expect(new ProjectRepository().findById(PROJECT_ID)).rejects.toThrow(
      'query captured',
    );

    expect(findByPk.mock.calls[0]?.[1]?.include).toContainEqual(
      expect.objectContaining({
        as: 'parentProject',
        include: [
          buildCustomerReferenceInclude(),
          {
            model: ProjectMember,
            separate: true,
            include: [{ model: User, paranoid: false }],
          },
        ],
      }),
    );
  });
});

describe('project repository commercial order total', () => {
  const stubDatabase = (query: jest.Mock) =>
    Object.defineProperty(Project, 'sequelize', {
      value: { query },
      configurable: true,
    });

  afterEach(() => {
    Reflect.deleteProperty(Project, 'sequelize');
    jest.restoreAllMocks();
  });

  it('prices the accepted order from its items, discount and VAT', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          vatRate: '17.0000',
          projectId: PROJECT_ID,
          quotationId: 'quotation-1',
          discountPercent: '10.0000',
          targetPretaxAmount: null,
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { quotationId: 'quotation-1', quantity: '2.0000', quotedPrice: '300' },
        { quotationId: 'quotation-1', quantity: '1.0000', quotedPrice: '400' },
      ])
      .mockResolvedValue([]);
    stubDatabase(query);

    const summaries = await new ProjectRepository().findCommercialSummaries([
      PROJECT_ID,
    ]);

    expect(summaries.get(PROJECT_ID)).toMatchObject({
      hasOrder: true,
      orderTotal: '1053.00',
    });
  });

  it('reports no order total for apartments without an accepted order', async () => {
    const query = jest.fn().mockResolvedValue([]);
    stubDatabase(query);

    const summaries = await new ProjectRepository().findCommercialSummaries([
      PROJECT_ID,
    ]);

    expect(summaries.get(PROJECT_ID)).toMatchObject({
      hasOrder: false,
      orderTotal: null,
    });
    expect(query).toHaveBeenCalledTimes(5);
  });
});

describe('project repository apartment document links', () => {
  afterEach(() => {
    Reflect.deleteProperty(Project, 'sequelize');
    jest.restoreAllMocks();
  });

  it('lists published quotation, order and plan Drive files per apartment', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          projectId: PROJECT_ID,
          kind: 'quotation',
          number: '261201',
          fileId: 'file a',
          sourceVersion: 2,
        },
        {
          projectId: PROJECT_ID,
          kind: 'order',
          number: '261201',
          fileId: 'file-b',
          sourceVersion: 3,
        },
      ])
      .mockResolvedValueOnce([
        { projectId: PROJECT_ID, version: 4, driveId: 'plan-1' },
        { projectId: PROJECT_ID, version: 3, driveId: 'plan-0' },
      ]);
    Object.defineProperty(Project, 'sequelize', {
      value: { query },
      configurable: true,
    });

    const summaries = await new ProjectRepository().findCommercialSummaries([
      PROJECT_ID,
    ]);

    expect(summaries.get(PROJECT_ID)?.documents).toEqual({
      quotations: [
        {
          label: '261201 · גרסה 2',
          url: 'https://drive.google.com/open?id=file%20a',
        },
      ],
      orders: [
        {
          label: '261201 · גרסה 3',
          url: 'https://drive.google.com/open?id=file-b',
        },
      ],
      plans: [
        { label: 'גרסה 4', url: 'https://drive.google.com/open?id=plan-1' },
        { label: 'גרסה 3', url: 'https://drive.google.com/open?id=plan-0' },
      ],
    });
  });
});
