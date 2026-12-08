import type { ExecutionStateType } from './project-execution.constant';

export interface IExecutionMark {
  by: string;
  at: string;
  state: ExecutionStateType;
}

export type TExecutionMarks = { [itemKey: string]: IExecutionMark };

export interface IExecutionRow {
  name: string;
  projectId: string;
  floor: number | null;
  marks: TExecutionMarks;
  apartment: string | null;
}

export interface IExecutionTeamMember {
  name: string;
  userId: string;
}

export interface IProjectExecution {
  canMark: boolean;
  /** The building that owns the team (the project itself, or the parent of an apartment). */
  buildingId: string;
  canEditTeam: boolean;
  rows: IExecutionRow[];
  team: IExecutionTeamMember[];
}
