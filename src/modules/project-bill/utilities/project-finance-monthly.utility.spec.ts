import { toFinanceMonths } from './project-finance-monthly.utility';
import type { IProjectBill } from '../interfaces/project-bill.interface';

const bill = (patch: Partial<IProjectBill>): IProjectBill =>
  ({
    billDate: null,
    paidAt: null,
    paidAmount: null,
    submittedAmount: null,
    ...patch,
  }) as IProjectBill;

describe('toFinanceMonths', () => {
  const now = new Date('2026-12-08T10:00:00Z');

  it('returns the 12 months ending with the current one', () => {
    const months = toFinanceMonths([], now);

    expect(months).toHaveLength(12);
    expect(months[0].month).toBe('2026-01');
    expect(months[11].month).toBe('2026-12');
  });

  it('crosses the year boundary', () => {
    const months = toFinanceMonths([], new Date('2027-02-10T10:00:00Z'));

    expect(months[0].month).toBe('2026-03');
    expect(months[11].month).toBe('2027-02');
  });

  it('sums submitted by bill date and collected by paid date', () => {
    const months = toFinanceMonths(
      [
        bill({
          billDate: '2026-10-05',
          submittedAmount: '1000.50',
          paidAt: '2026-11-20',
          paidAmount: '1000.50',
        }),
        bill({ billDate: '2026-10-25', submittedAmount: '200' }),
        bill({ billDate: '2025-01-01', submittedAmount: '999' }),
      ],
      now,
    );
    const find = (key: string) => months.find((item) => item.month === key);

    expect(find('2026-10')).toMatchObject({ submitted: 1200.5, collected: 0 });
    expect(find('2026-11')).toMatchObject({ submitted: 0, collected: 1000.5 });
  });
});
