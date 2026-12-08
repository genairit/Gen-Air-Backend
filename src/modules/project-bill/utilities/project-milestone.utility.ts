import type {
  IProjectMilestone,
  IProjectMilestoneView,
  TProjectMilestoneWrite,
} from '../interfaces/project-payment-milestone.interface';

import { CENTS_PER_UNIT, sumAmounts, subtractAmounts } from './money.utility';
import type { ProjectMilestoneDto } from '../dto/replace-project-milestones.dto';

const PERCENT_HUNDREDTHS = 100;
const FULL_PERCENT_HUNDREDTHS = 100 * PERCENT_HUNDREDTHS;

export const toPercentHundredths = (percent: string): number =>
  Math.round(Number(percent) * PERCENT_HUNDREDTHS);

export const sumPercentHundredths = (
  milestones: Pick<IProjectMilestone, 'percent'>[],
): number =>
  milestones.reduce(
    (total, milestone) => total + toPercentHundredths(milestone.percent),
    0,
  );

export const toMilestoneAmount = (
  orderTotal: number | null,
  percent: string,
): number | null => {
  if (orderTotal === null) {
    return null;
  }

  const cents = Math.round(orderTotal * CENTS_PER_UNIT);
  const shareCents = Math.round(
    (cents * toPercentHundredths(percent)) / FULL_PERCENT_HUNDREDTHS,
  );

  return shareCents / CENTS_PER_UNIT;
};

const withRemainderOnLast = (
  views: IProjectMilestoneView[],
  orderTotal: number | null,
): IProjectMilestoneView[] => {
  const isComplete = sumPercentHundredths(views) === FULL_PERCENT_HUNDREDTHS;
  const last = views[views.length - 1];

  if (orderTotal === null || !isComplete || !last) {
    return views;
  }

  const previous = sumAmounts(
    views.slice(0, -1).map((view) => String(view.amount)),
  );

  return [
    ...views.slice(0, -1),
    { ...last, amount: subtractAmounts(orderTotal, String(previous)) },
  ];
};

export const toMilestoneViews = (
  milestones: IProjectMilestone[],
  orderTotal: number | null,
): IProjectMilestoneView[] =>
  withRemainderOnLast(
    milestones.map((milestone) => ({
      ...milestone,
      amount: toMilestoneAmount(orderTotal, milestone.percent),
    })),
    orderTotal,
  );

export const toMilestoneWrites = (
  projectId: string,
  milestones: ProjectMilestoneDto[],
): TProjectMilestoneWrite[] =>
  milestones.map((milestone, index) => ({
    projectId,
    position: index + 1,
    label: milestone.label,
    percent: milestone.percent,
    isReached: milestone.isReached,
    triggerEvent: milestone.triggerEvent ?? 'manual',
  }));

export const toDueNow = (
  milestones: IProjectMilestoneView[],
  billed: number,
): number | null => {
  const hasAmounts = milestones.some((milestone) => milestone.amount !== null);

  if (!hasAmounts) {
    return null;
  }

  const reached = sumAmounts(
    milestones
      .filter((milestone) => milestone.isReached)
      .map((milestone) => String(milestone.amount ?? 0)),
  );

  return Math.max(0, subtractAmounts(reached, String(billed)));
};
