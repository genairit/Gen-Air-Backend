import { mock } from 'jest-mock-extended';
import { BadRequestException } from '@nestjs/common';
import { ActivityLogService } from './activity-log.service';
import { ActivityLogRepository } from './activity-log.repository';
import { ActivityEntityType } from './constants/activity-log.constant';

describe('ActivityLogService', () => {
  const repository = mock<ActivityLogRepository>();
  const service = new ActivityLogService(repository);

  beforeEach(() => jest.resetAllMocks());

  it('truncates text to the column length when recording', async () => {
    await service.record({
      actorId: null,
      projectId: null,
      text: 'x'.repeat(600),
      entityId: 'entity-1',
      entityType: ActivityEntityType.TASK,
    });

    const [saved] = repository.create.mock.calls[0];
    expect(saved.text).toHaveLength(500);
  });

  it('requires an entity or a project to read a log', () => {
    expect(() =>
      service.getByFilter({
        entityId: null,
        projectId: null,
        entityType: ActivityEntityType.TASK,
      }),
    ).toThrow(BadRequestException);
  });
});
