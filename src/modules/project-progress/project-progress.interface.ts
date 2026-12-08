import type { TaskStatusType } from '../task/constants/task-status.constant';

export interface IProgressRow {
  name: string;
  taskCount: number;
  projectId: string;
  floor: number | null;
  apartment: string | null;
  /** The apartment's most recently touched task, if it has any. */
  latest: {
    title: string;
    taskType: string;
    updatedAt: string;
    assignee: string | null;
    status: TaskStatusType;
  } | null;
}

export interface IProgressOpenTask {
  id: string;
  title: string;
  taskType: string;
  isUrgent: boolean;
  projectName: string;
  status: TaskStatusType;
  assignee: string | null;
}

export interface IProjectProgress {
  rows: IProgressRow[];
  openTaskCount: number;
  /** Open (not completed) tasks of the project and its apartments, urgent first, at most 12. */
  openTasks: IProgressOpenTask[];
}
