import { mock } from 'jest-mock-extended';
import type { Transaction } from 'sequelize';
import { QuotationService } from '../quotation.service';
import { UserService } from '@Modules/user/user.service';
import { QuotationRepository } from '../quotation.repository';
import { ProjectService } from '@Modules/project/project.service';
import type { ICommercialPricedOption } from './commercial-pricing';
import { CommercialDraftsService } from './commercial-drafts.service';
import { CommercialIntakeRepository } from './commercial-intake.repository';
import type { IArchitectAnalysisJob } from '../architect-analysis.repository';

const job: IArchitectAnalysisJob = {
  actorId: 'actor',
  attempt: 1,
  projectId: 'project',
  fileIds: ['file'],
  generation: 1,
  quotationId: 'quotation',
  quoteVersion: 3,
};

const option: ICommercialPricedOption = {
  name: 'Option A',
  totalCost: '0',
  totalSale: '0',
  grossMargin: null,
  quoteLines: [],
  costLines: [],
};

const setup = (projectType: {
  canHaveApartments: boolean;
  detailFieldSet?: string;
}) => {
  const intakes = {
    register: jest.fn(),
    storeAlternatives: jest.fn(),
    get: jest.fn().mockResolvedValue({ alternativeQuotes: {} }),
  };
  const projects = {
    quotationSnapshot: jest.fn().mockResolvedValue({
      projectTypeId: 'type',
      parentProjectId: null,
      projectType,
    }),
    quotationContext: jest.fn().mockResolvedValue({ customerId: 'customer' }),
  };
  const users = {
    findById: jest.fn().mockResolvedValue({ id: 'actor', role: 'admin' }),
  };
  const quotations = { applyArchitectAnalysis: jest.fn().mockResolvedValue(4) };
  const service = new CommercialDraftsService(
    mock<CommercialIntakeRepository>(intakes),
    mock<ProjectService>(projects),
    mock<UserService>(users),
    mock<QuotationService>(quotations),
    mock<QuotationRepository>(),
  );
  return { service, intakes, quotations };
};

describe(CommercialDraftsService.name, () => {
  const transaction = mock<Transaction>();

  it('leaves building projects to the residential pricing path', async () => {
    const { service, intakes, quotations } = setup({
      canHaveApartments: true,
    });

    await expect(service.apply(job, [option], transaction)).resolves.toEqual({
      version: null,
      links: [],
    });
    expect(intakes.register).not.toHaveBeenCalled();
    expect(quotations.applyArchitectAnalysis).not.toHaveBeenCalled();
  });

  it('skips projects without automatic quotations', async () => {
    const { service, intakes } = setup({ canHaveApartments: false });

    await expect(service.apply(job, [option], transaction)).resolves.toEqual({
      version: null,
      links: [],
    });
    expect(intakes.register).not.toHaveBeenCalled();
  });

  it('writes commercial drafts into the current quotation', async () => {
    const { service, intakes, quotations } = setup({
      canHaveApartments: false,
      detailFieldSet: 'company',
    });

    await expect(service.apply(job, [option], transaction)).resolves.toEqual({
      version: 4,
      links: [{ name: 'Option A', quotationId: 'quotation' }],
    });
    expect(intakes.register).toHaveBeenCalledWith(
      'project',
      'type',
      transaction,
    );
    expect(quotations.applyArchitectAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'quotation',
        expectedVersion: 3,
        buildingPrototype: false,
      }),
      transaction,
    );
  });
});
