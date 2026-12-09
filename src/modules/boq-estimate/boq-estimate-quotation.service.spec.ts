import { mock } from 'jest-mock-extended';
import { ConflictException } from '@nestjs/common';
import type { Sequelize } from 'sequelize-typescript';
import { BoqEstimateService } from './boq-estimate.service';
import type { IBoqEstimate } from './boq-estimate.interface';
import { QuotationService } from '@Modules/quotation/quotation.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { BoqEstimateQuotationService } from './boq-estimate-quotation.service';

const actor = { id: 'user-1' } as unknown as IAuthorizedUser;

const estimate = (missing: unknown[] = []): IBoqEstimate =>
  ({
    id: 'e1',
    projectId: 'p1',
    scope: 'ac',
    data: { types: [{ id: 't1', name: 'דירה', count: 2, system: 'wa' }] },
    result: {
      missing,
      smoke: [],
      types: [{ id: 't1', ac: 100, vent: 0, count: 2, total: 200, lines: [] }],
    },
  }) as unknown as IBoqEstimate;

describe('BoqEstimateQuotationService', () => {
  const estimates = mock<BoqEstimateService>();
  const quotations = mock<QuotationService>();
  const queries: string[] = [];
  let rows: Record<string, unknown[]> = {};
  const sequelize = {
    transaction: (work: (tx: object) => Promise<unknown>) => work({}),
    query: (sql: string) => {
      queries.push(sql);
      const key = Object.keys(rows).find((part) => sql.includes(part));

      return Promise.resolve(key ? rows[key] : []);
    },
  } as unknown as Sequelize;
  const service = new BoqEstimateQuotationService(
    sequelize,
    estimates,
    quotations,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    queries.length = 0;
    rows = {
      'FROM projects': [{ customerId: 'c1' }],
      'FOR UPDATE': [{ quotationId: null }],
    };
  });

  it('refuses while any line has no price', async () => {
    estimates.get.mockResolvedValue(estimate([{ code: 'X' }]));

    await expect(service.produce('e1', actor)).rejects.toThrow(
      ConflictException,
    );
  });

  it('refuses when the project has no customer', async () => {
    estimates.get.mockResolvedValue(estimate());
    rows['FROM projects'] = [{ customerId: null }];

    await expect(service.produce('e1', actor)).rejects.toThrow(
      ConflictException,
    );
  });

  it('creates a draft and links it to the estimate', async () => {
    estimates.get.mockResolvedValue(estimate());
    quotations.createEngineeringEstimateDraft.mockResolvedValue('q1');

    await expect(service.produce('e1', actor)).resolves.toEqual({
      quotationId: 'q1',
      created: true,
    });
    const input = quotations.createEngineeringEstimateDraft.mock.calls[0][0];
    expect(input).toMatchObject({ projectId: 'p1', customerId: 'c1' });
    expect(input.lines[0]).toMatchObject({
      quantity: '2',
      unitPrice: '100.00',
    });
    expect(queries.some((sql) => sql.includes('SET quotation_id'))).toBe(true);
  });

  it('updates the linked draft instead of creating another', async () => {
    estimates.get.mockResolvedValue(estimate());
    rows['FOR UPDATE'] = [{ quotationId: 'q-old' }];
    quotations.replaceDraftLines.mockResolvedValue(3);

    await expect(service.produce('e1', actor)).resolves.toEqual({
      quotationId: 'q-old',
      created: false,
    });
    expect(quotations.createEngineeringEstimateDraft.mock.calls).toHaveLength(
      0,
    );
  });

  it('creates a new draft when the linked one is no longer a draft', async () => {
    estimates.get.mockResolvedValue(estimate());
    rows['FOR UPDATE'] = [{ quotationId: 'q-sent' }];
    quotations.replaceDraftLines.mockResolvedValue(null);
    quotations.createEngineeringEstimateDraft.mockResolvedValue('q-new');

    await expect(service.produce('e1', actor)).resolves.toEqual({
      quotationId: 'q-new',
      created: true,
    });
  });
});
