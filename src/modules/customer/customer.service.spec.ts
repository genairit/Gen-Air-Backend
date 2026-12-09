import {
  PRIORITY_SYNC_STATUSES,
  EMPTY_CUSTOMER_SYNC_STATUS_COUNTS,
} from './constants/priority-sync-status.constant';

import { Test } from '@nestjs/testing';
import { mock } from 'jest-mock-extended';
import { UniqueConstraintError } from 'sequelize';
import { CustomerService } from './customer.service';
import { Customer } from './entities/customer.entity';
import { CustomerRepository } from './customer.repository';
import { ICustomer } from './interfaces/customer.interface';
import { PAYMENT_TERMS } from '@Constants/payment-terms.constant';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PROJECT_DETAIL_FIELD_SETS } from '@Constants/project-detail-field-set.constant';
import { createCustomerDependencyFixtures } from '@Modules/customer-contact/testing/customer-dependencies.fixture';

const CUSTOMER: ICustomer = {
  id: 'customer-1',
  paymentTerms: null,
  paymentSchedule: [],
  deletedAt: null,
  priorityId: null,
  taxId: '514123456',
  createdById: 'user-1',
  phone: '052-1234567',
  prioritySyncedAt: null,
  prioritySyncError: null,
  prioritySyncAttempts: 0,
  name: 'בבלי נדל״ן ופיתוח',
  contactName: 'ישראל ישראלי',
  email: 'office@bavli.co.il',
  address: 'הרצל 12, תל אביב-יפו',
  customerType: PROJECT_DETAIL_FIELD_SETS.COMPANY,
  createdAt: new Date('2026-10-13T00:00:00.000Z'),
  updatedAt: new Date('2026-10-13T00:00:00.000Z'),
  prioritySyncStatus: PRIORITY_SYNC_STATUSES.PENDING,
};

const createService = async () => {
  const dependencies = createCustomerDependencyFixtures();
  const customer = mock<Customer>({ ...CUSTOMER });
  customer.paymentSchedule = [];
  customer.paymentTerms = null;
  customer.update.mockResolvedValue(customer);
  jest.spyOn(Customer, 'findByPk').mockResolvedValue(customer);
  const customerRepository = {
    create: jest.fn().mockResolvedValue(CUSTOMER),
    update: jest.fn().mockResolvedValue(true),
    findByTaxId: jest.fn().mockResolvedValue(null),
    findById: jest.fn().mockResolvedValue(CUSTOMER),
    softDelete: jest.fn().mockResolvedValue(true),
    findByFilter: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
    countsFor: jest.fn().mockResolvedValue([]),
    countBySyncStatus: jest
      .fn()
      .mockResolvedValue([
        { prioritySyncStatus: PRIORITY_SYNC_STATUSES.FAILED, count: 2 },
      ]),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      CustomerService,
      ...dependencies.providers,
      { provide: CustomerRepository, useValue: customerRepository },
    ],
  }).compile();

  return {
    service: moduleRef.get(CustomerService),
    customerRepository,
    dependencies,
    customer,
  };
};

afterEach(() => jest.restoreAllMocks());

describe('CustomerService.getById', () => {
  it('throws when the customer does not exist', async () => {
    const { service, customerRepository } = await createService();
    customerRepository.findById.mockResolvedValue(null);

    await expect(service.getById('missing')).rejects.toThrow(NotFoundException);
  });
});

describe('CustomerService.getByFilter', () => {
  it('passes missing filters as null and applies the default batch size', async () => {
    const { service, customerRepository } = await createService();

    await service.getByFilter({});

    expect(customerRepository.findByFilter).toHaveBeenCalledWith(
      { search: null, clientKind: null, prioritySyncStatus: null },
      { batchCursor: null, batchSize: 50 },
    );
  });
});

describe('CustomerService.getByFilter counts', () => {
  it('adds project and open quotation counts to each customer', async () => {
    const { service, customerRepository } = await createService();
    customerRepository.findByFilter.mockResolvedValue({
      items: [{ id: 'c1', get: () => ({ id: 'c1', name: 'לקוח' }) }],
      nextCursor: null,
    });
    customerRepository.countsFor.mockResolvedValue([
      { customerId: 'c1', projectCount: 3, openQuotationCount: 2 },
    ]);

    const page = await service.getByFilter({ clientKind: 'developer' });

    expect(customerRepository.countsFor).toHaveBeenCalledWith(['c1']);
    expect(page.items[0]).toMatchObject({
      projectCount: 3,
      openQuotationCount: 2,
    });
  });
});

describe('CustomerService.getSyncStatusCounts', () => {
  it('fills statuses without customers with zero', async () => {
    const { service } = await createService();

    await expect(service.getSyncStatusCounts()).resolves.toEqual({
      ...EMPTY_CUSTOMER_SYNC_STATUS_COUNTS,
      [PRIORITY_SYNC_STATUSES.FAILED]: 2,
    });
  });
});

describe('CustomerService.update', () => {
  it('updates own details through the customer transaction without directory permissions', async () => {
    const { service, customer, dependencies } = await createService();
    const changes = { phone: '+442071838750' };
    await service.update(CUSTOMER.id, changes);
    expect(dependencies.ownContact.setDetails).toHaveBeenCalledWith(
      customer,
      changes,
      dependencies.transaction,
    );
    expect(jest.spyOn(customer, 'update')).toHaveBeenLastCalledWith(
      { phone: null, email: null, contactName: null },
      { transaction: dependencies.transaction },
    );
  });

  it('rejects deprecated contact-person edits instead of silently dropping them', async () => {
    const { service, customer, dependencies } = await createService();
    await expect(
      service.update(CUSTOMER.id, { contactName: 'אדם אחר' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(jest.spyOn(customer, 'update')).not.toHaveBeenCalled();
    expect(dependencies.ownContact.setDetails).not.toHaveBeenCalled();
  });

  it('rejects a schedule-only PATCH conflicting with the stored preset before any write', async () => {
    const { service, customer, dependencies } = await createService();
    customer.paymentTerms = PAYMENT_TERMS.PREPAID;
    await expect(
      service.update(CUSTOMER.id, {
        paymentSchedule: [{ percent: '100', text: 'במסירה' }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(jest.spyOn(customer, 'update')).not.toHaveBeenCalled();
    expect(dependencies.ownContact.setDetails).not.toHaveBeenCalled();
  });

  it('rejects a preset-only PATCH conflicting with the stored custom schedule', async () => {
    const { service, customer } = await createService();
    customer.paymentSchedule = [{ percent: '100', text: 'במסירה' }];
    await expect(
      service.update(CUSTOMER.id, {
        paymentTerms: PAYMENT_TERMS.PREPAID,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(jest.spyOn(customer, 'update')).not.toHaveBeenCalled();
  });

  it('keeps legacy Other unchanged on an unrelated customer edit', async () => {
    const { service, customer } = await createService();
    customer.paymentTerms = PAYMENT_TERMS.OTHER;
    await service.update(CUSTOMER.id, { address: 'כתובת חדשה' });
    expect(jest.spyOn(customer, 'update')).toHaveBeenCalledWith(
      expect.objectContaining({ address: 'כתובת חדשה' }),
      expect.anything(),
    );
    expect(customer.paymentTerms).toBe(PAYMENT_TERMS.OTHER);
    expect(customer.paymentSchedule).toEqual([]);
  });

  it('clears a custom default only through an explicit complete configuration', async () => {
    const { service, customer, dependencies } = await createService();
    customer.paymentSchedule = [{ percent: '100', text: 'במסירה' }];
    await service.update(CUSTOMER.id, {
      paymentTerms: null,
      paymentSchedule: [],
    });
    expect(jest.spyOn(customer, 'update')).toHaveBeenCalledWith(
      { paymentTerms: null, paymentSchedule: [] },
      { transaction: dependencies.transaction },
    );
  });

  it('preserves an existing custom schedule when payment fields are omitted', async () => {
    const { service, customer, dependencies } = await createService();
    const schedule = [{ percent: '100', text: 'במסירה' }];
    customer.paymentSchedule = schedule;
    await service.update(CUSTOMER.id, { address: 'כתובת חדשה' });
    expect(jest.spyOn(customer, 'update')).toHaveBeenCalledWith(
      { address: 'כתובת חדשה' },
      { transaction: dependencies.transaction },
    );
    expect(customer.paymentSchedule).toBe(schedule);
    expect(customer.paymentSchedule).toEqual([
      { percent: '100', text: 'במסירה' },
    ]);
  });

  it('does not check availability when the tax id is unchanged', async () => {
    const { service, customerRepository, dependencies } = await createService();

    await service.update(CUSTOMER.id, { taxId: CUSTOMER.taxId });

    expect(customerRepository.findByTaxId).not.toHaveBeenCalled();
    expect(dependencies.ownContact.setDetails).not.toHaveBeenCalled();
  });

  it('rejects a tax id that belongs to another customer', async () => {
    const { service, customerRepository } = await createService();
    customerRepository.findByTaxId.mockResolvedValue({
      ...CUSTOMER,
      id: 'customer-2',
    });

    await expect(
      service.update(CUSTOMER.id, { taxId: '520000001' }),
    ).rejects.toThrow(ConflictException);
    expect(customerRepository.update).not.toHaveBeenCalled();
  });

  it('clears the tax id without checking availability', async () => {
    const { service, customer, customerRepository, dependencies } =
      await createService();

    await service.update(CUSTOMER.id, { taxId: null });

    expect(customerRepository.findByTaxId).not.toHaveBeenCalled();
    expect(jest.spyOn(customer, 'update')).toHaveBeenCalledWith(
      { taxId: null },
      { transaction: dependencies.transaction },
    );
  });

  it('throws when the customer does not exist', async () => {
    const { service } = await createService();
    jest.spyOn(Customer, 'findByPk').mockResolvedValue(null);

    await expect(service.update('missing', { name: 'x' })).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('CustomerService.delete', () => {
  it('throws when there is no customer to delete', async () => {
    const { service, customerRepository } = await createService();
    customerRepository.softDelete.mockResolvedValue(false);

    await expect(service.delete('missing')).rejects.toThrow(NotFoundException);
  });
});

describe('CustomerService.create', () => {
  const input = {
    name: CUSTOMER.name,
    taxId: '514287937',
    phone: CUSTOMER.phone,
    email: CUSTOMER.email,
    address: CUSTOMER.address,
    contactName: CUSTOMER.contactName,
    customerType: CUSTOMER.customerType,
  };

  afterEach(() => jest.restoreAllMocks());

  it('copies a legacy selected contact into customer-owned details instead of linking it', async () => {
    const { service, dependencies } = await createService();
    await service.create(
      {
        ...input,
        contactName: null,
        phone: null,
        email: null,
        primaryContactId: 'contact-existing',
      },
      'trusted-user',
    );
    expect(dependencies.ownContact.copyDetails).toHaveBeenCalledWith(
      CUSTOMER,
      'contact-existing',
      dependencies.transaction,
    );
    expect(dependencies.ownContact.setDetails).not.toHaveBeenCalled();
  });

  it('propagates a missing legacy contact before reporting creation success', async () => {
    const { service, customerRepository, dependencies } = await createService();
    dependencies.ownContact.copyDetails.mockRejectedValueOnce(
      new NotFoundException(),
    );
    await expect(
      service.create(
        {
          ...input,
          contactName: null,
          phone: null,
          email: null,
          primaryContactId: 'missing',
        },
        'trusted-user',
      ),
    ).rejects.toThrow(NotFoundException);
    expect(customerRepository.findById).not.toHaveBeenCalled();
  });

  it('rejects mixing an existing contact with inline contact fields', async () => {
    const { service, customerRepository } = await createService();
    await expect(
      service.create(
        { ...input, primaryContactId: 'contact-existing' },
        'trusted-user',
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(customerRepository.create).not.toHaveBeenCalled();
  });

  it.each([null, undefined])(
    'creates a customer with tax id %p without a duplicate lookup',
    async (taxId) => {
      const { service, customerRepository, dependencies } =
        await createService();

      await service.create({ ...input, taxId }, 'trusted-user');

      expect(customerRepository.findByTaxId).not.toHaveBeenCalled();
      expect(customerRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ taxId: null }),
        dependencies.transaction,
      );
    },
  );

  it('persists only creation fields with the authenticated creator and returns the stored customer', async () => {
    const { service, customerRepository, dependencies } = await createService();

    await expect(service.create(input, 'trusted-user')).resolves.toEqual(
      CUSTOMER,
    );
    expect(customerRepository.create).toHaveBeenCalledWith(
      {
        ...input,
        contactName: null,
        phone: null,
        email: null,
        paymentTerms: null,
        paymentSchedule: [],
        clientKind: null,
        createdById: 'trusted-user',
      },
      dependencies.transaction,
    );
    expect(dependencies.ownContact.setDetails).toHaveBeenCalledWith(
      CUSTOMER,
      { phone: input.phone, email: input.email },
      dependencies.transaction,
    );
    expect(customerRepository.findById).toHaveBeenCalledWith(
      CUSTOMER.id,
      undefined,
    );
  });

  it('propagates initial-contact failure to roll back customer creation', async () => {
    const { service, customerRepository, dependencies } = await createService();
    const failure = new Error('contact failed');
    dependencies.ownContact.setDetails.mockRejectedValueOnce(failure);
    await expect(service.create(input, 'trusted-user')).rejects.toBe(failure);
    expect(customerRepository.findById).not.toHaveBeenCalled();
  });

  it('creates empty own details without placeholder phone or email values', async () => {
    const { service, customerRepository, dependencies } = await createService();
    const withoutContact = {
      ...input,
      contactName: null,
      phone: null,
      email: null,
    };
    await expect(
      service.create(withoutContact, 'trusted-user'),
    ).resolves.toEqual(CUSTOMER);
    expect(customerRepository.create).toHaveBeenCalledWith(
      {
        ...withoutContact,
        createdById: 'trusted-user',
        paymentTerms: null,
        paymentSchedule: [],
        clientKind: null,
      },
      dependencies.transaction,
    );
    expect(dependencies.ownContact.setDetails).toHaveBeenCalledWith(
      CUSTOMER,
      { phone: null, email: null },
      dependencies.transaction,
    );
  });

  it('persists a configured custom schedule', async () => {
    const { service, customerRepository } = await createService();
    const paymentSchedule = [{ percent: '100', text: 'במסירה' }];
    await service.create(
      { ...input, paymentTerms: null, paymentSchedule },
      'trusted-user',
    );
    expect(customerRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ paymentTerms: null, paymentSchedule }),
      expect.anything(),
    );
  });

  it.each([
    { paymentTerms: PAYMENT_TERMS.OTHER, paymentSchedule: [] },
    {
      paymentTerms: null,
      paymentSchedule: [{ percent: '80', text: 'במסירה' }],
    },
  ])(
    'rejects an unconfigured new default before creating any customer: %j',
    async (configuration) => {
      const { service, customerRepository, dependencies } =
        await createService();
      await expect(
        service.create({ ...input, ...configuration }, 'trusted-user'),
      ).rejects.toMatchObject({ status: 400 });
      expect(customerRepository.create).not.toHaveBeenCalled();
      expect(dependencies.ownContact.setDetails).not.toHaveBeenCalled();
    },
  );

  it('rejects an existing registration number before writing', async () => {
    const { service, customerRepository } = await createService();
    customerRepository.findByTaxId.mockResolvedValue(CUSTOMER);

    await expect(service.create(input, 'trusted-user')).rejects.toThrow(
      ConflictException,
    );
    expect(customerRepository.create).not.toHaveBeenCalled();
  });

  it('translates the database registration constraint race into a conflict', async () => {
    const { service, customerRepository } = await createService();
    const parent = Object.assign(new Error('duplicate registration'), {
      sql: '',
      constraint: 'uq_customers_tax_id',
    });
    customerRepository.create.mockRejectedValue(
      new UniqueConstraintError({ parent }),
    );

    await expect(service.create(input, 'trusted-user')).rejects.toThrow(
      ConflictException,
    );
  });

  it.each(['uq_unrelated_constraint', null])(
    'preserves an unrelated database error (%s)',
    async (constraint) => {
      const { service, customerRepository } = await createService();
      const parent = Object.assign(new Error('database failure'), {
        sql: '',
        constraint,
      });
      const error = constraint ? new UniqueConstraintError({ parent }) : parent;
      customerRepository.create.mockRejectedValue(error);

      await expect(service.create(input, 'trusted-user')).rejects.toBe(error);
    },
  );
});
