import { TaskSortType } from '../constants/task-sort.constant';
import { IUser } from '@Modules/user/interfaces/user.interface';
import { TaskStatusType } from '../constants/task-status.constant';
import { IProject } from '@Modules/project/interfaces/project.interface';
import { ICustomer } from '@Modules/customer/interfaces/customer.interface';
import { TaskType, ProtectedTaskType } from '../constants/task-type.constant';
import { TaskProjectAttributeType } from '../constants/task-include.constant';
import { CustomerReferenceAttributeType } from '@Modules/customer/constants/customer-reference.constant';

export type TTaskCustomer = Pick<ICustomer, CustomerReferenceAttributeType>;

export type TTaskParentProject = Pick<IProject, TaskProjectAttributeType> & {
  customer?: TTaskCustomer | null;
};

export type TTaskProject = TTaskParentProject & {
  parentProject?: TTaskParentProject | null;
};

export interface ICaseChecklistItem {
  id: string;
  text: string;
  done: boolean;
  /** Due date, YYYY-MM-DD. */
  due?: string | null;
  /** One of the editable item stages (settings `itemStages`), e.g. "גבייה". */
  stage?: string | null;
  /** Set when the item is ticked: date (YYYY-MM-DD) and who. */
  doneAt?: string | null;
  doneBy?: string | null;
}

export interface ITask {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  isUrgent: boolean;
  taskType: TaskType;
  createdById: string;
  dueDate: Date | null;
  status: TaskStatusType;
  deletedAt: Date | null;
  isCaseGeneral?: boolean;
  followUpAt: Date | null;
  assignee?: IUser | null;
  projectId: string | null;
  createdBy?: IUser | null;
  waitingFor: string | null;
  customerId: string | null;
  assigneeId: string | null;
  description: string | null;
  urgencyMarkedAt: Date | null;
  project?: TTaskProject | null;
  urgencyMarkedBy?: IUser | null;
  customer?: TTaskCustomer | null;
  urgencyMarkedById: string | null;
  caseChecklist?: ICaseChecklistItem[];
}

export interface IProtectedTaskSlot {
  id: string;
  available: boolean;
  taskType: ProtectedTaskType;
}

export interface ITaskFilter {
  sort?: TaskSortType;
  search: string | null;
  projectId: string | null;
  isUrgent: boolean | null;
  assigneeId: string | null;
  customerId: string | null;
  unassigned: boolean | null;
  taskType?: TaskType | null;
  status: TaskStatusType | null;
  includeQueueQuotation?: boolean;
}
export type TTaskEditableAttributes = Pick<
  ITask,
  | 'title'
  | 'projectId'
  | 'customerId'
  | 'assigneeId'
  | 'description'
  | 'dueDate'
>;
export type TTaskCreationAttributes = TTaskEditableAttributes &
  Pick<ITask, 'createdById'> &
  Partial<Pick<ITask, 'taskType' | 'status' | 'isCaseGeneral'>>;
export type TTaskStateAttributes = Pick<
  ITask,
  | 'waitingFor'
  | 'followUpAt'
  | 'status'
  | 'isUrgent'
  | 'urgencyMarkedById'
  | 'urgencyMarkedAt'
>;
export type TTaskUpdateAttributes = Partial<
  TTaskEditableAttributes & TTaskStateAttributes
>;
export interface ITaskUrgentEvent {
  taskId: string;
  changedById: string;
  projectId: string | null;
  customerId: string | null;
  assigneeId: string | null;
}

export type TTaskLink = Pick<ITask, 'projectId' | 'customerId'>;

export type TTaskLinkInput = Partial<TTaskLink>;

export type TTaskStatusCounts = Record<TaskStatusType, number>;

export interface ITaskCounts {
  total: number;
  urgent: number;
  byStatus: TTaskStatusCounts;
}
export interface ITaskCountRow {
  count: number;
  isUrgent: boolean;
  status: TaskStatusType;
}
export interface ITaskCursor {
  id: string;
  isUrgent: boolean;
  dueDate: Date | null;
}

export interface ITaskCursorContext {
  sort: TaskSortType;
  position: ITaskCursor;
}

export interface ITaskCursorPageOptions {
  batchSize: number;
  sort?: TaskSortType;
}
