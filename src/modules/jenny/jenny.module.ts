import { Module } from '@nestjs/common';
import { JennyService } from './jenny.service';
import { JennyController } from './jenny.controller';
import { LLM_PROVIDER } from '@Constants/llm.constant';
import { TaskModule } from '@Modules/task/task.module';
import { JennyContextRegistry } from './jenny-context.registry';
import { ProjectModule } from '@Modules/project/project.module';
import { QuotationModule } from '@Modules/quotation/quotation.module';
import { createJennyLlmProvider } from './utilities/jenny-settings.utility';
import { QuotationJennyTool } from './contexts/project/tools/quotation.tool';
import { CatalogueItemModule } from '@Modules/catalogue-item/catalogue-item.module';
import { ProjectTasksJennyTool } from './contexts/project/tools/project-tasks.tool';
import { ProjectStatusJennyTool } from './contexts/project/tools/project-status.tool';
import { WorkspaceTasksJennyTool } from './contexts/workspace/tools/workspace-tasks.tool';
import { ProjectDocumentModule } from '@Modules/project-document/project-document.module';
import { ProjectDocumentsJennyTool } from './contexts/project/tools/project-documents.tool';
import { ProjectJennyContextService } from './contexts/project/project-jenny-context.service';
import { WorkspaceCatalogueJennyTool } from './contexts/workspace/tools/workspace-catalogue.tool';
import { WorkspaceJennyContextService } from './contexts/workspace/workspace-jenny-context.service';
import { WorkspaceQuotationsJennyTool } from './contexts/workspace/tools/workspace-quotations.tool';
import { ProjectDocumentSearchJennyTool } from './contexts/project/tools/project-document-search.tool';

@Module({
  imports: [
    ProjectModule,
    QuotationModule,
    ProjectDocumentModule,
    TaskModule,
    CatalogueItemModule,
  ],
  controllers: [JennyController],
  providers: [
    JennyService,
    JennyContextRegistry,
    ProjectJennyContextService,
    WorkspaceJennyContextService,
    WorkspaceTasksJennyTool,
    WorkspaceQuotationsJennyTool,
    WorkspaceCatalogueJennyTool,
    ProjectStatusJennyTool,
    QuotationJennyTool,
    ProjectDocumentsJennyTool,
    ProjectDocumentSearchJennyTool,
    ProjectTasksJennyTool,
    { provide: LLM_PROVIDER, useFactory: createJennyLlmProvider },
  ],
})
export class JennyModule {}
