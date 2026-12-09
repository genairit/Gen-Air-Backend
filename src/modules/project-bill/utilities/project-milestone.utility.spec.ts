import {
  toDueNow,
  toMilestoneViews,
  toMilestoneWrites,
  toMilestoneAmount,
} from './project-milestone.utility';

import type { IProjectMilestone } from '../interfaces/project-payment-milestone.interface';

const buildMilestone = (
  percent: string,
  isReached: boolean,
): IProjectMilestone => ({
  percent,
  isReached,
  position: 1,
  label: 'שלב',
  id: 'milestone-id',
  projectId: 'project-id',
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

describe('toMilestoneAmount', () => {
  it('takes the percent of the order total in cents', () => {
    expect(toMilestoneAmount(3300000, '10')).toBe(330000);
    expect(toMilestoneAmount(1000.01, '33.33')).toBe(333.3);
  });

  it('has no amount without an order total', () => {
    expect(toMilestoneAmount(null, '10')).toBeNull();
  });
});

describe('toMilestoneWrites', () => {
  it('numbers the milestones in the order they were sent', () => {
    const writes = toMilestoneWrites('project-id', [
      { percent: '10', label: 'מקדמה', isReached: true },
      {
        percent: '90',
        label: 'מסירה',
        isReached: false,
        triggerEvent: 'end',
      },
    ]);

    expect(writes.map((write) => write.position)).toEqual([1, 2]);
    expect(writes[1]).toEqual({
      position: 2,
      percent: '90',
      label: 'מסירה',
      isReached: false,
      triggerEvent: 'end',
      projectId: 'project-id',
    });
    expect(writes[0].triggerEvent).toBe('manual');
  });
});

describe('toDueNow', () => {
  it('has no figure when no milestone has an amount', () => {
    expect(
      toDueNow(toMilestoneViews([buildMilestone('10', true)], null), 0),
    ).toBeNull();
    expect(toDueNow([], 0)).toBeNull();
  });

  it('sums only the reached milestones and subtracts the billed amount', () => {
    const milestones = toMilestoneViews(
      [buildMilestone('25', true), buildMilestone('25', false)],
      1000,
    );

    expect(toDueNow(milestones, 100)).toBe(150);
  });

  it('never goes below zero when more was billed than reached', () => {
    const milestones = toMilestoneViews([buildMilestone('10', true)], 1000);

    expect(toDueNow(milestones, 500)).toBe(0);
  });
});

describe('toMilestoneViews', () => {
  it('gives the last stage the remainder so the stages add up to the order total', () => {
    const views = toMilestoneViews(
      [
        buildMilestone('33.33', false),
        buildMilestone('33.33', false),
        buildMilestone('33.34', false),
      ],
      100,
    );

    expect(views.map((view) => view.amount)).toEqual([33.33, 33.33, 33.34]);
    expect(
      views.reduce((total, view) => total + Number(view.amount), 0),
    ).toBeCloseTo(100, 2);
  });

  it('keeps each rounded amount when the percentages do not add up to 100', () => {
    const views = toMilestoneViews(
      [buildMilestone('10', false), buildMilestone('30', false)],
      1000.01,
    );

    expect(views.map((view) => view.amount)).toEqual([100, 300]);
  });
});
