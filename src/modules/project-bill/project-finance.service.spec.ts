import { NotFoundException } from '@nestjs/common';
import { ProjectFinanceService } from './project-finance.service';
import { Project } from '@Modules/project/entities/project.entity';
import { toProjectFinanceRows } from './utilities/project-finance.utility';

describe('collection state', () => {
  const service = new ProjectFinanceService();

  afterEach(() => jest.restoreAllMocks());

  it('saves only the fields that were sent, trims the handler and clears on null', async () => {
    const update = jest.fn();
    jest
      .spyOn(Project, 'findOne')
      .mockResolvedValue({ update } as unknown as Project);

    await service.updateCollection('p1', { stage: 'claim', handler: ' דנה ' });
    expect(update).toHaveBeenLastCalledWith({
      collectionStage: 'claim',
      collectionHandler: 'דנה',
    });

    await service.updateCollection('p1', {
      stage: null,
      followUpOn: '2026-12-31',
    });
    expect(update).toHaveBeenLastCalledWith({
      collectionStage: null,
      collectionFollowUpOn: '2026-12-31',
    });

    await service.updateCollection('p1', { handler: '   ' });
    expect(update).toHaveBeenLastCalledWith({ collectionHandler: null });
  });

  it('rejects an unknown or non-building project', async () => {
    jest.spyOn(Project, 'findOne').mockResolvedValue(null);

    await expect(service.updateCollection('x', {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('carries stage, handler and follow-up date into the finance row', () => {
    const [row] = toProjectFinanceRows(
      [
        {
          id: 'b',
          name: 'בניין',
          phase: null,
          customerName: null,
          stage: 'collection',
          handler: 'דנה',
          followUpOn: '2027-01-05',
        },
      ],
      {
        bills: [],
        milestones: [],
        orders: [{ projectId: 'b', amount: '100' }],
      },
    );

    expect(row).toMatchObject({
      stage: 'collection',
      handler: 'דנה',
      followUpOn: '2027-01-05',
    });
  });
});
