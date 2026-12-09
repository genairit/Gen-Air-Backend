import { ActivityEntityType } from '../constants/activity-log.constant';

export interface IActivityLog {
  id: string;
  text: string;
  createdAt: Date;
  updatedAt: Date;
  entityId: string;
  actorId: string | null;
  kind: 'event' | 'note';
  projectId: string | null;
  entityType: ActivityEntityType;
}

export type TActivityLogWrite = Pick<
  IActivityLog,
  'text' | 'actorId' | 'entityId' | 'projectId' | 'entityType'
> &
  Partial<Pick<IActivityLog, 'kind'>>;

export interface IActivityLogFilter {
  entityId: string | null;
  projectId: string | null;
  entityType: ActivityEntityType | null;
}

export const PROJECT_TIMELINE_KINDS = {
  STAGE: 'stage',
  TASK: 'task',
  QUOTATION: 'quotation',
  NOTE: 'note',
} as const;

export type ProjectTimelineKind =
  (typeof PROJECT_TIMELINE_KINDS)[keyof typeof PROJECT_TIMELINE_KINDS];

/** One line of a project's merged history: stage moves, task and quotation status changes, and logged notes. */
export interface IProjectTimelineEntry {
  at: Date;
  id: string;
  /** Task title, quotation number, stage name or the logged text. */
  subject: string;
  toStatus: string | null;
  actorName: string | null;
  kind: ProjectTimelineKind;
  fromStatus: string | null;
}

export interface IEntityLogEntry {
  id: string;
  text: string;
  createdAt: Date;
  kind: 'event' | 'note';
  actorId: string | null;
  actorName: string | null;
}
