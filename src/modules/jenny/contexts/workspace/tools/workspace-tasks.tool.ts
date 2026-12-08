import {
  IJennyTool,
  IJennyToolResult,
  TJennyToolArguments,
  IJennyWorkspaceScope,
} from '../../../interfaces/jenny.interface';

import {
  TASK_STATUSES,
  TaskStatusType,
} from '@Modules/task/constants/task-status.constant';

import { Injectable } from '@nestjs/common';
import { TaskService } from '@Modules/task/task.service';
import { currentDateOnly } from '@Utilities/date.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { JENNY_LIMITS } from '../../../constants/jenny.constant';
import { TASK_SORTS } from '@Modules/task/constants/task-sort.constant';
import { toTaskSummary } from '../../project/project-jenny-context.utility';
import { WORKSPACE_JENNY_TOOL_DEFINITIONS } from '../workspace-jenny-tools.constant';

const isStatus = (value: unknown): value is TaskStatusType =>
  typeof value === 'string' &&
  (Object.values(TASK_STATUSES) as string[]).includes(value);

@Injectable()
export class WorkspaceTasksJennyTool implements IJennyTool<IJennyWorkspaceScope> {
  readonly definition = WORKSPACE_JENNY_TOOL_DEFINITIONS.LIST_TASKS;
  readonly requiredPermissions = [PERMISSIONS.TASKS_READ];

  constructor(private readonly taskService: TaskService) {}

  async execute(
    { userId }: IJennyWorkspaceScope,
    args: TJennyToolArguments,
  ): Promise<IJennyToolResult> {
    const search = typeof args.query === 'string' ? args.query.trim() : '';
    const page = await this.taskService.getByFilter({
      sort: TASK_SORTS.DUE_DATE_ASC,
      batchSize: JENNY_LIMITS.MAX_LISTED_TASKS,
      ...(search.length >= JENNY_LIMITS.MIN_SEARCH_QUERY_LENGTH && { search }),
      ...(isStatus(args.status) && { status: args.status }),
      ...(args.mineOnly === true && { assigneeId: userId }),
      ...(args.urgentOnly === true && { isUrgent: true }),
    });

    return {
      sources: [],
      data: {
        asOfDate: currentDateOnly(),
        tasks: page.items.map(toTaskSummary),
        hasMoreMatchingTasks: page.nextCursor !== null,
      },
    };
  }
}
