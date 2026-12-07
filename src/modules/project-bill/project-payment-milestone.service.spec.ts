import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ProjectPaymentMilestoneService } from './project-payment-milestone.service';
import type { ProjectPaymentMilestoneRepository } from './project-payment-milestone.repository';
import type { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const transaction = { id: 'transaction' };
const milestone = (percent: string, label = 'שלב') => ({
  label,
  percent,
  isReached: false,
});

const setUp = () => {
  const repository = {
    lockBuilding: jest.fn().mockResolvedValue({ id: 'project-id' }),
    replace: jest.fn().mockResolvedValue([]),
  };
  const transactions = { run: jest.fn((work) => work(transaction)) };
  const service = new ProjectPaymentMilestoneService(
    repository as unknown as ProjectPaymentMilestoneRepository,
    transactions as unknown as DatabaseTransactionService,
  );

  return { service, repository };
};

describe('ProjectPaymentMilestoneService', () => {
  it('locks the building and replaces its milestones in one transaction', async () => {
    const { service, repository } = setUp();

    await service.replace('project-id', {
      milestones: [milestone('10', 'מקדמה'), milestone('90', 'מסירה')],
    });

    expect(repository.lockBuilding).toHaveBeenCalledWith(
      'project-id',
      transaction,
    );
    expect(repository.replace).toHaveBeenCalledWith(
      'project-id',
      [
        expect.objectContaining({ position: 1, percent: '10', label: 'מקדמה' }),
        expect.objectContaining({ position: 2, percent: '90', label: 'מסירה' }),
      ],
      transaction,
    );
  });

  it('accepts a list that adds up to less than 100', async () => {
    const { service } = setUp();

    await expect(
      service.replace('project-id', { milestones: [milestone('10')] }),
    ).resolves.toEqual([]);
  });

  it('rejects percentages that add up to more than 100', async () => {
    const { service, repository } = setUp();

    await expect(
      service.replace('project-id', {
        milestones: [milestone('90'), milestone('10.01')],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.replace).not.toHaveBeenCalled();
  });

  it('rejects a project that is not a building', async () => {
    const { service, repository } = setUp();
    repository.lockBuilding.mockResolvedValue(null);

    await expect(
      service.replace('project-id', { milestones: [milestone('10')] }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
