import { NotFoundException } from '@nestjs/common';
import { EngineeringFileService } from './engineering-file.service';

const ITEM_ID = '11111111-1111-4111-8111-111111111111';

const setup = (checklist: object[] = []) => {
  const task = {
    id: 'task-1',
    projectId: 'project-1',
    isCaseGeneral: true,
    caseChecklist: checklist,
    update: jest.fn().mockResolvedValue(undefined),
  };
  const tasks = { findById: jest.fn().mockResolvedValue(task) };
  const transactions = {
    run: jest.fn((work: (transaction: object) => Promise<unknown>) => work({})),
  };
  const service = new EngineeringFileService(
    tasks as never,
    {} as never,
    transactions as never,
    {} as never,
  );
  const saved = () =>
    (task.update.mock.calls as unknown[][])[0][0] as {
      caseChecklist: object[];
    };
  return { service, task, tasks, saved };
};

describe('Case checklist items on any task', () => {
  it('accepts items on a task that is not the case-general one and records who ticked', async () => {
    const stored = { id: ITEM_ID, text: 'א', done: false };
    const { service, task, saved } = setup([stored]);
    task.isCaseGeneral = false;

    await service.putItem(
      'project-1',
      'task-1',
      ITEM_ID,
      { text: 'א', done: true },
      { id: 'u1', name: 'דנה לוי' },
    );

    expect(saved().caseChecklist[0]).toMatchObject({
      done: true,
      doneBy: 'דנה לוי',
      doneAt: new Date().toISOString().slice(0, 10),
    });
  });

  it('drops the tick details when the item is un-ticked', async () => {
    const { service, saved } = setup([
      { id: ITEM_ID, text: 'א', done: true, doneAt: '2026-12-01', doneBy: 'x' },
    ]);

    await service.putItem('project-1', 'task-1', ITEM_ID, {
      text: 'א',
      done: false,
    });

    expect(saved().caseChecklist[0]).not.toHaveProperty('doneAt');
  });
});

describe('Case checklist items', () => {
  it('stores the stage and due date of a new item', async () => {
    const { service, saved } = setup();

    await service.putItem('project-1', 'task-1', ITEM_ID, {
      text: ' להגיש חשבון ',
      done: false,
      stage: 'הגשת חשבון',
      due: '2026-12-20',
    });

    expect(saved().caseChecklist).toEqual([
      {
        id: ITEM_ID,
        text: 'להגיש חשבון',
        done: false,
        stage: 'הגשת חשבון',
        due: '2026-12-20',
      },
    ]);
  });

  it('keeps the stored stage and due date when a toggle omits them, and clears on null', async () => {
    const stored = {
      id: ITEM_ID,
      text: 'א',
      done: false,
      stage: 'גבייה',
      due: '2026-12-01',
    };
    const toggled = setup([stored]);
    await toggled.service.putItem('project-1', 'task-1', ITEM_ID, {
      text: 'א',
      done: true,
    });
    expect(toggled.saved().caseChecklist[0]).toMatchObject({
      done: true,
      stage: 'גבייה',
      due: '2026-12-01',
    });

    const cleared = setup([stored]);
    await cleared.service.putItem('project-1', 'task-1', ITEM_ID, {
      text: 'א',
      done: false,
      due: null,
    });
    expect(cleared.saved().caseChecklist[0]).toMatchObject({
      stage: 'גבייה',
      due: null,
    });
  });

  it('deletes one item and rejects a task of another project', async () => {
    const { service, saved } = setup([
      { id: ITEM_ID, text: 'א', done: false },
      { id: 'other', text: 'ב', done: true },
    ]);
    await service.deleteItem('project-1', 'task-1', ITEM_ID);
    expect(saved().caseChecklist).toEqual([
      { id: 'other', text: 'ב', done: true },
    ]);

    await expect(
      service.deleteItem('another-project', 'task-1', ITEM_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
