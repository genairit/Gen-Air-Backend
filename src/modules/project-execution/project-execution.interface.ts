import type {
  ExecutionStateType,
  IExecutionStageDefinition,
} from './project-execution.constant';

export interface IExecutionMark {
  by: string;
  at: string;
  state: ExecutionStateType;
}

export type TExecutionMarks = { [itemKey: string]: IExecutionMark };

export interface IExecutionRow {
  name: string;
  projectId: string;
  note: string | null;
  floor: number | null;
  pipeIn: string | null;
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
  /** Manager of a building: may rewrite the payment stages. */
  canEditTerms: boolean;
  rows: IExecutionRow[];
  team: IExecutionTeamMember[];
  /** The building's own stages, or the defaults until a manager edits them. */
  stages: IExecutionStageDefinition[];
}
