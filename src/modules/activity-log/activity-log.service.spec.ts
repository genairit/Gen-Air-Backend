import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { mock } from 'jest-mock-extended';
import { ActivityLogService } from './activity-log.service';
import { ActivityLogRepository } from './activity-log.repository';
import { Project } from '@Modules/project/entities/project.entity';
import { ActivityEntityType } from './constants/activity-log.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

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

describe('ActivityLogService project notes', () => {
  afterEach(() => jest.restoreAllMocks());

  it('records a note against the project as the actor', async () => {
    jest
      .spyOn(Project, 'findByPk')
      .mockResolvedValue({ id: 'project-1' } as Project);
    const repository = mock<ActivityLogRepository>();
    const service = new ActivityLogService(repository);

    await service.addProjectNote('project-1', 'התקשרנו ללקוח', 'user-1');

    expect(repository.create.mock.calls[0][0]).toMatchObject({
      text: 'התקשרנו ללקוח',
      actorId: 'user-1',
      projectId: 'project-1',
      entityId: 'project-1',
      entityType: ActivityEntityType.PROJECT,
    });
  });

  it('rejects a note for a project that does not exist', async () => {
    jest.spyOn(Project, 'findByPk').mockResolvedValue(null);
    const service = new ActivityLogService(mock<ActivityLogRepository>());

    await expect(
      service.addProjectNote('missing', 'x', 'user-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ActivityLogService project timeline', () => {
  it('delegates to the repository for the project', async () => {
    const repository = mock<ActivityLogRepository>();
    const entries = [{ id: 'task:1', kind: 'task' }] as never;
    repository.findProjectTimeline.mockResolvedValue(entries);
    const service = new ActivityLogService(repository);

    await expect(service.getProjectTimeline('p1')).resolves.toBe(entries);
    expect(repository.findProjectTimeline).toHaveBeenCalledWith('p1');
  });
});

describe('ActivityLogService entity logs', () => {
  const repository = mock<ActivityLogRepository>();
  const service = new ActivityLogService(repository);
  const actor = (permissions: string[]) =>
    ({ id: 'user-1', permissions }) as unknown as IAuthorizedUser;

  beforeEach(() => jest.resetAllMocks());

  it('reads a customer log only with customers.read', async () => {
    repository.findEntityEntries.mockResolvedValue([]);

    await expect(
      service.getEntityLog(ActivityEntityType.CUSTOMER, 'c1', actor([])),
    ).rejects.toThrow(ForbiddenException);
    await service.getEntityLog(
      ActivityEntityType.CUSTOMER,
      'c1',
      actor(['customers.read']),
    );
    expect(repository.findEntityEntries.mock.calls[0]).toEqual([
      'customer',
      'c1',
    ]);
  });

  it('writes a task note with the actor and no project', async () => {
    repository.entityExists.mockResolvedValue(true);
    repository.create.mockResolvedValue({} as never);

    await service.addEntityNote(
      ActivityEntityType.TASK,
      't1',
      'called',
      actor(['tasks.update']),
    );

    expect(repository.create.mock.calls[0][0]).toMatchObject({
      entityType: 'task',
      entityId: 't1',
      actorId: 'user-1',
      projectId: null,
    });
  });

  it('refuses a note on a missing or deleted quotation', async () => {
    repository.entityExists.mockResolvedValue(false);

    await expect(
      service.addEntityNote(
        ActivityEntityType.QUOTATION,
        'q1',
        'x',
        actor(['quotations.update']),
      ),
    ).rejects.toThrow(NotFoundException);
    expect(repository.entityExists.mock.calls[0]).toEqual(['quotations', 'q1']);
  });

  it('refuses a note without the update permission', async () => {
    await expect(
      service.addEntityNote(
        ActivityEntityType.CUSTOMER,
        'c1',
        'x',
        actor(['customers.read']),
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe('ActivityLogService notes and events', () => {
  const repository = mock<ActivityLogRepository>();
  const service = new ActivityLogService(repository);
  const actor = (id: string, permissions: string[]) =>
    ({ id, permissions }) as unknown as IAuthorizedUser;
  const note = (over: object) =>
    ({
      id: 'n1',
      kind: 'note',
      actorId: 'author',
      entityType: ActivityEntityType.CUSTOMER,
      ...over,
    }) as never;

  beforeEach(() => jest.resetAllMocks());

  it('lets the author edit their note', async () => {
    repository.findById.mockResolvedValue(note({}));

    await service.updateNote(
      'n1',
      'new',
      actor('author', ['customers.update']),
    );

    expect(repository.updateText.mock.calls[0]).toEqual(['n1', 'new']);
  });

  it('refuses another user without settings.manage but allows a manager', async () => {
    repository.findById.mockResolvedValue(note({}));

    await expect(
      service.deleteNote('n1', actor('other', ['customers.update'])),
    ).rejects.toThrow(ForbiddenException);
    await service.deleteNote(
      'n1',
      actor('other', ['customers.update', 'settings.manage']),
    );
    expect(repository.remove.mock.calls[0]).toEqual(['n1']);
  });

  it('does not touch automatic events', async () => {
    repository.findById.mockResolvedValue(note({ kind: 'event' }));

    await expect(
      service.updateNote('n1', 'x', actor('author', ['customers.update'])),
    ).rejects.toThrow(NotFoundException);
  });

  it('never fails the caller when an event cannot be written', async () => {
    repository.create.mockRejectedValue(new Error('db down'));

    await expect(
      service.recordEvent(ActivityEntityType.TASK, 't1', 'x', 'u1'),
    ).resolves.toBeUndefined();
  });
});
