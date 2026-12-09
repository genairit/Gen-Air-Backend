import type { IProjectBill } from '../interfaces/project-bill.interface';
import type { IFinanceMonth } from '../interfaces/project-finance.interface';

const MONTHS = 12;

const toMonthKey = (year: number, month: number) =>
  `${year}-${String(month).padStart(2, '0')}`;

const israelMonth = (now: Date): { year: number; month: number } => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const pick = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);

  return { year: pick('year'), month: pick('month') };
};

/** Submitted (by bill date) and collected (by payment date) per month for the 12 months ending with the current one. */
export const toFinanceMonths = (
  bills: IProjectBill[],
  now: Date,
): IFinanceMonth[] => {
  const current = israelMonth(now);
  const months: IFinanceMonth[] = [];
  for (let back = MONTHS - 1; back >= 0; back -= 1) {
    const index = current.year * 12 + (current.month - 1) - back;
    months.push({
      month: toMonthKey(Math.floor(index / 12), (index % 12) + 1),
      submitted: 0,
      collected: 0,
    });
  }
  const byKey = new Map(months.map((item) => [item.month, item]));
  for (const bill of bills) {
    const submittedAt = bill.billDate?.slice(0, 7);
    const submitted = submittedAt ? byKey.get(submittedAt) : undefined;
    if (submitted) {
      submitted.submitted += Number(bill.submittedAmount ?? 0);
    }
    const paidAmount = Number(bill.paidAmount ?? 0);
    const collectedAt = (bill.paidAt ?? bill.billDate)?.slice(0, 7);
    const collected = collectedAt ? byKey.get(collectedAt) : undefined;
    if (collected && paidAmount > 0) {
      collected.collected += paidAmount;
    }
  }

  return months.map((item) => ({
    ...item,
    submitted: Math.round(item.submitted * 100) / 100,
    collected: Math.round(item.collected * 100) / 100,
  }));
};
