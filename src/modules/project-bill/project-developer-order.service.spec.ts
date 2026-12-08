import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ProjectDeveloperOrderService } from './project-developer-order.service';
import type { ProjectDeveloperOrder } from './entities/project-developer-order.entity';
import type { ProjectMilestoneTriggerService } from './project-milestone-trigger.service';
import type { ProjectDeveloperOrderRepository } from './project-developer-order.repository';
import type { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const PROJECT_ID = 'project-id';
const transaction = { id: 'transaction' };

const buildOrder = (changes: {
  id?: string;
  isMain?: boolean;
  amount?: string;
}) => {
  const order = {
    id: changes.id ?? 'order-id',
    amount: changes.amount ?? '100',
    isMain: changes.isMain ?? false,
    update: jest.fn(),
    destroy: jest.fn(),
  };
  order.update.mockResolvedValue(order);

  return order;
};

const setUp = () => {
  const repository = {
    findBuilding: jest.fn().mockResolvedValue({
      id: PROJECT_ID,
      tenantSheetUrl: null,
      developerProfitPct: '10',
      developerPaymentTerms: 'עכבון',
      developerRetentionTerms: null,
      developerInsuranceTerms: null,
    }),
    findByProject: jest.fn().mockResolvedValue([]),
    findAgreedPrices: jest.fn().mockResolvedValue({
      apartmentCount: 0,
      pricedApartmentCount: 0,
      sum: null,
    }),
    findInProject: jest.fn(),
    create: jest.fn().mockImplementation((values) => Promise.resolve(values)),
    clearMain: jest.fn().mockResolvedValue(undefined),
    setAgreedPrices: jest.fn().mockResolvedValue([]),
  };
  const transactions = {
    run: jest.fn((work) => work(transaction)),
  };
  const milestones = { reach: jest.fn().mockResolvedValue(0) };
  const service = new ProjectDeveloperOrderService(
    repository as unknown as ProjectDeveloperOrderRepository,
    transactions as unknown as DatabaseTransactionService,
    milestones as unknown as ProjectMilestoneTriggerService,
  );

  return { service, repository, milestones };
};

describe('ProjectDeveloperOrderService', () => {
  describe('list', () => {
    it('returns the orders with their total', async () => {
      const { service, repository } = setUp();
      repository.findByProject.mockResolvedValue([
        buildOrder({ amount: '3300000', isMain: true }),
        buildOrder({ amount: '125000.50' }),
      ]);

      const result = await service.list(PROJECT_ID);

      expect(result.total).toBe(3425000.5);
      expect(result.agreedPrices.difference).toBe(3425000.5);
      expect(result.details).toEqual({
        profitPct: '10',
        tenantSheetUrl: null,
        paymentTerms: 'עכבון',
        retentionTerms: null,
        insuranceTerms: null,
      });
      expect(result.orders).toHaveLength(2);
    });

    it('compares the agreed apartment prices with the order total', async () => {
      const { service, repository } = setUp();
      repository.findByProject.mockResolvedValue([
        buildOrder({ amount: '3300000', isMain: true }),
      ]);
      repository.findAgreedPrices.mockResolvedValue({
        sum: '3030339',
        apartmentCount: 57,
        pricedApartmentCount: 54,
      });

      const { agreedPrices } = await service.list(PROJECT_ID);

      expect(agreedPrices).toEqual({
        sum: 3030339,
        difference: 269661,
        apartmentCount: 57,
        pricedApartmentCount: 54,
      });
    });

    it('leaves the difference empty for a building without developer orders', async () => {
      const { service, repository } = setUp();
      repository.findAgreedPrices.mockResolvedValue({
        sum: '48933',
        apartmentCount: 3,
        pricedApartmentCount: 1,
      });

      const result = await service.list(PROJECT_ID);

      expect(result.total).toBeNull();
      expect(result.agreedPrices.difference).toBeNull();
    });

    it('rejects a project that is not a building', async () => {
      const { service, repository } = setUp();
      repository.findBuilding.mockResolvedValue(null);

      await expect(service.list(PROJECT_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('makes the first order of a building the main order', async () => {
      const { service, repository, milestones } = setUp();

      await service.create(PROJECT_ID, { amount: '100' });

      expect(milestones.reach).toHaveBeenCalledWith(
        PROJECT_ID,
        'sign',
        transaction,
      );
      expect(repository.clearMain).toHaveBeenCalledWith(
        PROJECT_ID,
        transaction,
      );
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ isMain: true }),
        transaction,
      );
    });

    it('keeps the existing main order when an extra order is added', async () => {
      const { service, repository } = setUp();
      repository.findByProject.mockResolvedValue([
        buildOrder({ isMain: true }),
      ]);

      await service.create(PROJECT_ID, { amount: '50' });

      expect(repository.clearMain).not.toHaveBeenCalled();
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ isMain: false }),
        transaction,
      );
    });

    it('moves the main flag when the new order is marked main', async () => {
      const { service, repository } = setUp();
      repository.findByProject.mockResolvedValue([
        buildOrder({ isMain: true }),
      ]);

      await service.create(PROJECT_ID, { amount: '50', isMain: true });

      expect(repository.clearMain).toHaveBeenCalledWith(
        PROJECT_ID,
        transaction,
      );
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ isMain: true }),
        transaction,
      );
    });
  });

  describe('update', () => {
    it('refuses to unmark the main order', async () => {
      const { service, repository } = setUp();
      repository.findInProject.mockResolvedValue(buildOrder({ isMain: true }));

      await expect(
        service.update(PROJECT_ID, 'order-id', { isMain: false }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('moves the main flag when another order is marked main', async () => {
      const { service, repository } = setUp();
      const order = buildOrder({ isMain: false });
      repository.findInProject.mockResolvedValue(order);

      await service.update(PROJECT_ID, 'order-id', { isMain: true });

      expect(repository.clearMain).toHaveBeenCalledWith(
        PROJECT_ID,
        transaction,
      );
      expect(order.update).toHaveBeenCalledWith(
        { isMain: true },
        { transaction },
      );
    });

    it('rejects an order of another building', async () => {
      const { service, repository } = setUp();
      repository.findInProject.mockResolvedValue(null);

      await expect(
        service.update(PROJECT_ID, 'order-id', { amount: '1' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('delete', () => {
    it('promotes the next order when the main order is deleted', async () => {
      const { service, repository } = setUp();
      const next = buildOrder({ id: 'next' });
      repository.findInProject.mockResolvedValue(buildOrder({ isMain: true }));
      repository.findByProject.mockResolvedValue([next]);

      await service.delete(PROJECT_ID, 'order-id');

      expect(next.update).toHaveBeenCalledWith(
        { isMain: true },
        { transaction },
      );
    });

    it('leaves the main order alone when an extra order is deleted', async () => {
      const { service, repository } = setUp();
      const order = buildOrder({ isMain: false });
      repository.findInProject.mockResolvedValue(order);

      await service.delete(PROJECT_ID, 'order-id');

      expect(order.destroy).toHaveBeenCalledWith({ transaction });
      expect(repository.findByProject).not.toHaveBeenCalled();
    });

    it('deletes the only order without promoting anything', async () => {
      const { service, repository } = setUp();
      repository.findInProject.mockResolvedValue(buildOrder({ isMain: true }));
      repository.findByProject.mockResolvedValue([]);

      await expect(
        service.delete(PROJECT_ID, 'order-id'),
      ).resolves.toBeUndefined();
    });
  });

  describe('setAgreedPrices', () => {
    const prices = [{ apartmentId: 'apartment-1', price: '48933' }];

    it('stores the prices in one transaction and returns the refreshed read', async () => {
      const { service, repository } = setUp();

      const result = await service.setAgreedPrices(PROJECT_ID, { prices });

      expect(repository.setAgreedPrices).toHaveBeenCalledWith(
        PROJECT_ID,
        prices,
        transaction,
      );
      expect(result.agreedPrices.apartmentCount).toBe(0);
    });

    it('rejects the same apartment priced twice', async () => {
      const { service, repository } = setUp();

      await expect(
        service.setAgreedPrices(PROJECT_ID, { prices: [...prices, ...prices] }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.setAgreedPrices).not.toHaveBeenCalled();
    });

    it('rejects prices for apartments outside the building', async () => {
      const { service, repository } = setUp();
      repository.setAgreedPrices.mockResolvedValue(['apartment-1']);

      await expect(
        service.setAgreedPrices(PROJECT_ID, { prices }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a project that is not a building', async () => {
      const { service, repository } = setUp();
      repository.findBuilding.mockResolvedValue(null);

      await expect(
        service.setAgreedPrices(PROJECT_ID, { prices }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
