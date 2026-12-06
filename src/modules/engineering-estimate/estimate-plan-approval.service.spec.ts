import type {
  IEstimateLine,
  IEstimateRecord,
} from './interfaces/engineering-estimate.interface';

import { mock } from 'jest-mock-extended';
import type { Transaction } from 'sequelize';
import { ProjectService } from '@Modules/project/project.service';
import { EstimatePricingService } from './estimate-pricing.service';
import { CustomerService } from '@Modules/customer/customer.service';
import { EstimateApprovalService } from './estimate-approval.service';
import { QuotationService } from '@Modules/quotation/quotation.service';
import { EngineeringEstimateService } from './engineering-estimate.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { EngineeringEstimateRepository } from './engineering-estimate.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const line: IEstimateLine = {
  areaId: 'area',
  areaName: 'Floor 1',
  catalogueItemId: 'item',
  sku: 'AC-1',
  description: 'Air conditioner',
  unit: 'each',
  quantity: '2',
  unitPrice: '375',
  total: '750',
  provenance: null,
  source: 'manual',
};

const setup = () => {
  const transaction = {} as Transaction;
  const transactions = mock<DatabaseTransactionService>();
  transactions.run.mockImplementation((work) => work(transaction));
  const estimates = mock<EngineeringEstimateService>();
  const repository = mock<EngineeringEstimateRepository>();
  const projects = mock<ProjectService>();
  const customers = mock<CustomerService>();
  const quotations = mock<QuotationService>();
  const pricing = mock<EstimatePricingService>();
  const record: IEstimateRecord = {
    id: 'estimate',
    version: 3,
    name: 'כתב כמויות',
    updatedAt: new Date(),
    createdById: 'engineer',
    projectId: 'project',
    areas: [],
    questions: [],
    scope: 'hvac',
    setupStep: 'complete',
    architectDraft: {
      version: 3,
      quotationOnApproval: true,
      quotationId: null,
      pricing: { lines: [line], subtotal: '750.00' },
    },
  };
  estimates.lockVersion.mockResolvedValue(record);
  repository.revision.mockResolvedValue(null);
  repository.plans.mockResolvedValue([]);
  projects.quotationSnapshot.mockResolvedValue(
    mock({ name: 'Project', customerId: 'customer' }),
  );
  customers.getById.mockResolvedValue(
    mock({ name: 'Customer', id: 'customer' }),
  );
  quotations.createEngineeringEstimateDraft.mockResolvedValue('quotation');
  const request = {
    id: record.id,
    actor: mock<IAuthorizedUser>({ id: 'engineering-lead', permissions: [] }),
  };
  const service = new EstimateApprovalService(
    repository,
    estimates,
    transactions,
    mock(),
    pricing,
    projects,
    customers,
    quotations,
  );
  return {
    service,
    request,
    record,
    quotations,
    pricing,
    repository,
    transaction,
  };
};

it('creates one quotation from the reviewed quantities without requiring a sketch', async () => {
  const { service, request, record, quotations, repository, transaction } =
    setup();
  await service.approve(request, record.version);
  expect(quotations.createEngineeringEstimateDraft.mock.calls[0]).toEqual([
    { projectId: 'project', customerId: 'customer', lines: [line] },
    request.actor,
    transaction,
  ]);
  expect(repository.addApprovedPlanRevision.mock.calls[0]).toEqual([
    {
      id: record.id,
      version: record.version,
      approverId: request.actor.id,
      quotationId: 'quotation',
      snapshot: expect.objectContaining({
        lines: [line],
        subtotal: '750.00',
        samples: [],
        areaIds: ['area'],
      }) as unknown,
    },
    transaction,
  ]);
  repository.revision.mockResolvedValue(
    mock({ status: 'approved', quotationId: 'quotation' }),
  );
  await service.approve(request, record.version);
  expect(quotations.createEngineeringEstimateDraft.mock.calls).toHaveLength(1);
});

it('blocks approval until outstanding questions are answered', async () => {
  const { service, request, record, quotations } = setup();
  record.questions = [
    {
      id: 'question',
      prompt: 'Check duct',
      answer: null,
      options: ['Yes', 'No'],
    },
  ];
  await expect(service.approve(request, record.version)).rejects.toMatchObject({
    status: 409,
  });
  expect(quotations.createEngineeringEstimateDraft.mock.calls).toHaveLength(0);
});

it('uses recalculated quantities after an engineer changes the inputs', async () => {
  const { service, request, record, quotations, pricing } = setup();
  delete record.architectDraft?.pricing;
  const edited = { ...line, quantity: '3', total: '1125' };
  pricing.calculate.mockResolvedValue([edited]);
  await service.approve(request, record.version);
  expect(quotations.createEngineeringEstimateDraft.mock.calls[0]).toEqual([
    expect.objectContaining({ lines: [edited] }),
    request.actor,
    expect.anything(),
  ]);
});
