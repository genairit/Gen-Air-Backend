import { summarizeBilling } from './project-billing.utility';
import { toMilestoneViews } from './project-milestone.utility';
import type { IProjectBill } from '../interfaces/project-bill.interface';
import { PROJECT_BILL_STATUS } from '../constants/project-bill.constant';
import type { IProjectMilestone } from '../interfaces/project-payment-milestone.interface';

const buildBill = (changes: Partial<IProjectBill>): IProjectBill => ({
  id: 'bill-id',
  projectId: 'project-id',
  details: 'חשבון חלקי',
  billDate: null,
  submittedAmount: null,
  paidAmount: null,
  status: PROJECT_BILL_STATUS.PENDING_APPROVAL,
  approvedAt: null,
  paidAt: null,
  dealNo: null,
  taxInvoiceNo: null,
  receiptNo: null,
  notes: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...changes,
});

const buildMilestone = (
  percent: string,
  isReached: boolean,
): IProjectMilestone => ({
  id: `milestone-${percent}`,
  percent,
  isReached,
  position: 1,
  label: 'שלב',
  projectId: 'project-id',
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

describe('summarizeBilling', () => {
  it('sums paid and submitted amounts and subtracts paid from the order total', () => {
    const bills = [
      buildBill({ submittedAmount: '249000', paidAmount: '190290.50' }),
      buildBill({ submittedAmount: '112000', paidAmount: '112000' }),
      buildBill({ submittedAmount: '104633.5', paidAmount: null }),
    ];

    expect(summarizeBilling(bills, 3300000, [])).toEqual({
      paid: 302290.5,
      submitted: 465633.5,
      orderTotal: 3300000,
      balance: 2997709.5,
      dueNow: null,
    });
  });

  it('leaves the balance empty when the building has no developer order total', () => {
    expect(
      summarizeBilling([buildBill({ paidAmount: '10' })], null, []),
    ).toEqual({
      paid: 10,
      submitted: 0,
      orderTotal: null,
      balance: null,
      dueNow: null,
    });
  });

  it('adds money without floating point drift', () => {
    const bills = [
      buildBill({ paidAmount: '0.1' }),
      buildBill({ paidAmount: '0.2' }),
    ];

    expect(summarizeBilling(bills, null, []).paid).toBe(0.3);
  });

  it('reports zero totals for a building without bills', () => {
    expect(summarizeBilling([], 100, [])).toEqual({
      paid: 0,
      submitted: 0,
      orderTotal: 100,
      balance: 100,
      dueNow: null,
    });
  });

  it('never reports a negative balance when the building was paid more than ordered', () => {
    const bills = [buildBill({ paidAmount: '150' })];

    expect(summarizeBilling(bills, 100, []).balance).toBe(0);
  });

  it('asks to collect the reached milestones minus what was already billed', () => {
    const bills = [
      buildBill({ submittedAmount: '30000', paidAmount: '20000' }),
    ];
    const milestones = toMilestoneViews(
      [
        buildMilestone('10', true),
        buildMilestone('40', true),
        buildMilestone('50', false),
      ],
      100000,
    );

    expect(summarizeBilling(bills, 100000, milestones).dueNow).toBe(20000);
  });
});
