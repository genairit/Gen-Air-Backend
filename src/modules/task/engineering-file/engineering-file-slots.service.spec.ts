import { NotFoundException } from '@nestjs/common';
import { EngineeringFileService } from './engineering-file.service';

const USER = { id: 'u1', role: 'admin' } as never;

const setup = (owner: object | null = { name: 'מגדל', engineerId: 'eng' }) => {
  const created: Record<string, unknown>[] = [];
  const files = {
    owner: jest.fn().mockResolvedValue(owner),
    slots: jest.fn().mockResolvedValue([]),
    userExists: jest.fn().mockResolvedValue(true),
    setHandler: jest.fn().mockResolvedValue(undefined),
    reassignOpenTasks: jest.fn().mockResolvedValue(2),
  };
  const tasks = {
    findProtectedForProject: jest.fn().mockResolvedValue([]),
    create: jest.fn((attributes: Record<string, unknown>) => {
      created.push(attributes);
      return Promise.resolve({ id: 'new', status: attributes.status });
    }),
  };
  const transactions = {
    run: jest.fn((work: (transaction: object) => Promise<unknown>) => work({})),
    lockKey: jest.fn().mockResolvedValue(undefined),
  };
  const transitions = { create: jest.fn().mockResolvedValue(undefined) };
  const service = new EngineeringFileService(
    tasks as never,
    transitions as never,
    transactions as never,
    files as never,
  );

  return { service, files, created };
};

describe('Case slots and handlers', () => {
  it('starts a billing slot for the billing person and the others for the case handler', async () => {
    const { service, created } = setup({
      name: 'מגדל',
      engineerId: 'handler',
      billingHandlerId: 'billing',
    });

    await service.start('p1', 'billing', USER);
    await service.start('p1', 'order', USER);
    await service.start('p1', 'boq', USER);

    expect(created.map((task) => task.assigneeId)).toEqual([
      'billing',
      'handler',
      'handler',
    ]);
    expect(created.map((task) => task.taskType)).toEqual([
      'billing',
      'order',
      'boq',
    ]);
  });

  it('moves open tasks to a new case handler but not for the billing person', async () => {
    const { service, files } = setup();

    await expect(service.setHandler('p1', 'case', 'u2')).resolves.toEqual({
      moved: 2,
    });
    expect(files.setHandler).toHaveBeenCalledWith('p1', 'case', 'u2', {});
    await expect(service.setHandler('p1', 'billing', 'u3')).resolves.toEqual({
      moved: 0,
    });
    expect(files.reassignOpenTasks).toHaveBeenCalledTimes(1);
  });

  it('clears a handler without moving anything and rejects unknown files and people', async () => {
    const { service, files } = setup();
    await service.setHandler('p1', 'case', null);
    expect(files.reassignOpenTasks).not.toHaveBeenCalled();

    files.userExists.mockResolvedValue(false);
    await expect(service.setHandler('p1', 'case', 'ghost')).rejects.toThrow(
      NotFoundException,
    );
    const missing = setup(null);
    await expect(missing.service.setHandler('x', 'case', null)).rejects.toThrow(
      NotFoundException,
    );
  });
});
