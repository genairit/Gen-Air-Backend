import type {
  IProjectMilestone,
  IProjectMilestoneView,
  TProjectMilestoneWrite,
} from '../interfaces/project-payment-milestone.interface';

import { CENTS_PER_UNIT, sumAmounts, subtractAmounts } from './money.utility';
import type { ProjectMilestoneDto } from '../dto/replace-project-milestones.dto';

const PERCENT_BASE = 100;

export const toMilestoneAmount = (
  orderTotal: number | null,
  percent: string,
): number | null => {
  if (orderTotal === null) {
    return null;
  }

  const cents = Math.round(orderTotal * CENTS_PER_UNIT);

  return Math.round((cents * Number(percent)) / PERCENT_BASE) / CENTS_PER_UNIT;
};

export const toMilestoneViews = (
  milestones: IProjectMilestone[],
  orderTotal: number | null,
): IProjectMilestoneView[] =>
  milestones.map((milestone) => ({
    ...milestone,
    amount: toMilestoneAmount(orderTotal, milestone.percent),
  }));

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
