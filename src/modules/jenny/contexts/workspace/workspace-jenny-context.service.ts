import {
  IJennyTool,
  IJennyContextRequest,
  IJennyWorkspaceScope,
  IJennyResolvedContext,
  IJennyContextProvider,
} from '../../interfaces/jenny.interface';

import { Injectable } from '@nestjs/common';
import { TEXT } from '@Constants/text.constant';
import { JENNY_PROMPT } from '../../constants/jenny-prompt.constant';
import { WorkspaceTasksJennyTool } from './tools/workspace-tasks.tool';
import { bindPermittedTools } from '../../utilities/jenny-tool.utility';
import { WorkspaceCatalogueJennyTool } from './tools/workspace-catalogue.tool';
import { WorkspaceQuotationsJennyTool } from './tools/workspace-quotations.tool';

/** An assistant that is not tied to one project: read-only tools over tasks, quotations and the price list. */
@Injectable()
export class WorkspaceJennyContextService implements IJennyContextProvider {
  private readonly tools: readonly IJennyTool<IJennyWorkspaceScope>[];

  constructor(
    tasks: WorkspaceTasksJennyTool,
    quotations: WorkspaceQuotationsJennyTool,
    catalogue: WorkspaceCatalogueJennyTool,
  ) {
    this.tools = [tasks, quotations, catalogue];
  }

  resolve(request: IJennyContextRequest): Promise<IJennyResolvedContext> {
    const { user } = request;
    return Promise.resolve({
      prompt: [
        JENNY_PROMPT.WORKSPACE_CONTEXT_LABEL,
        JSON.stringify({
          user: [user.firstName, user.lastName].filter(Boolean).join(' '),
        }),
      ].join(TEXT.LINE_BREAK),
      tools: bindPermittedTools({
        user,
        tools: this.tools,
        scope: { userId: user.id },
      }),
    });
  }
}
