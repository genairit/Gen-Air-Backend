export interface IProjectMilestone {
  id: string;
  label: string;
  percent: string;
  createdAt: Date;
  updatedAt: Date;
  position: number;
  projectId: string;
  isReached: boolean;
}

export type TProjectMilestoneWrite = Omit<
  IProjectMilestone,
  'id' | 'createdAt' | 'updatedAt'
>;

export interface IProjectMilestoneView extends IProjectMilestone {
  amount: number | null;
}
