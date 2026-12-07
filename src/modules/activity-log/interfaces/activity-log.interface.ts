import { ActivityEntityType } from '../constants/activity-log.constant';

export interface IActivityLog {
  id: string;
  text: string;
  createdAt: Date;
  updatedAt: Date;
  entityId: string;
  actorId: string | null;
  projectId: string | null;
  entityType: ActivityEntityType;
}

export type TActivityLogWrite = Pick<
  IActivityLog,
  'text' | 'actorId' | 'entityId' | 'projectId' | 'entityType'
>;

export interface IActivityLogFilter {
  entityId: string | null;
  projectId: string | null;
  entityType: ActivityEntityType | null;
}
