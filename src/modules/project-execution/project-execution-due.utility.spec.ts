import { executionDue } from './project-execution-due.utility';
import type { IProjectExecution } from './project-execution.interface';

const mark = { by: 'a', at: 'x', state: 'done' as const };
const data = {
  stages: [
    { id: 's1', pct: 10, name: 'צנרות', items: [{ key: 'a', label: 'א' }] },
    {
      id: 's2',
      pct: 40,
      name: 'מאיידים',
      items: [
        { key: 'b', label: 'ב' },
        { key: 'c', label: 'ג' },
      ],
    },
  ],
  rows: [
    {
      projectId: 'p1',
      name: '1',
      floor: 1,
      apartment: '1',
      marks: { a: mark, b: mark, c: mark },
    },
    {
      projectId: 'p2',
      name: '2',
      floor: 1,
      apartment: '2',
      marks: { a: mark, b: mark },
    },
    { projectId: 'p3', name: '3', floor: 2, apartment: '3', marks: {} },
  ],
} as unknown as IProjectExecution;

describe('executionDue', () => {
  it('bills a stage only once all its items are marked, at its share of the agreed price', () => {
    const summary = executionDue(data, {
      p1: { price: 1000, customer: 'דנה' },
      p2: { price: 2000, customer: 'רון' },
    });

    expect(summary.total).toBe(3000);
    expect(summary.perStage).toEqual([300, 400]);
    expect(summary.due).toBe(700);
    expect(summary.rows.map((row) => row.balance)).toEqual([500, 1800, 0]);
  });
});
