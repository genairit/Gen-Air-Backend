import { toProjectFinanceRows } from './project-finance.utility';
import type { IProjectBill } from '../interfaces/project-bill.interface';
import type { IProjectMilestone } from '../interfaces/project-payment-milestone.interface';

const bill = (projectId: string, submitted: string, paid: string) =>
  ({ projectId, submittedAmount: submitted, paidAmount: paid }) as IProjectBill;
const milestone = (
  projectId: string,
  position: number,
  percent: string,
  isReached: boolean,
) =>
  ({
    projectId,
    position,
    percent,
    isReached,
    label: 'שלב',
  }) as IProjectMilestone;

describe('toProjectFinanceRows', () => {
  const buildings = [
    { id: 'a', name: 'מגדלי הים', phase: null, customerName: 'אלון' },
    { id: 'b', name: 'ריק', phase: null, customerName: null },
  ];

  it('summarizes orders, bills and reached stages per building and skips buildings without any', () => {
    const rows = toProjectFinanceRows(buildings, {
      orders: [{ projectId: 'a', amount: '1000' }],
      bills: [bill('a', '400', '300')],
      milestones: [
        milestone('a', 1, '50', true),
        milestone('a', 2, '50', false),
      ],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      projectId: 'a',
      orderTotal: 1000,
      submitted: 400,
      paid: 300,
      balance: 700,
      dueNow: 100,
    });
  });
});
