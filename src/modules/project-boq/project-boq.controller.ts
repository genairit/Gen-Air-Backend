import {
  Get,
  Put,
  Body,
  Post,
  Param,
  Patch,
  Query,
  Delete,
  HttpCode,
  HttpStatus,
  Controller,
  ParseIntPipe,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  ExportProjectBoqDto,
  AddProjectBoqLineDto,
  PreviewProjectBoqDto,
  GenerateProjectBoqDto,
  UpdateProjectBoqLineDto,
  ReplaceProjectBoqLinesDto,
} from './dto/project-boq.dto';

import { ProjectBoqService } from './project-boq.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectBoqJennyService } from './project-boq-jenny.service';
import { MaterialQueryDto } from '@Modules/material/dto/material.dto';
import { ProjectBoqExportService } from './project-boq-export.service';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@Controller('project-boq')
export class ProjectBoqController {
  constructor(
    private readonly service: ProjectBoqService,
    private readonly jenny: ProjectBoqJennyService,
    private readonly exports: ProjectBoqExportService,
  ) {}

  @Get('materials')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  materials(
    @Query() query: MaterialQueryDto,
  ): ReturnType<ProjectBoqService['materialsSearch']> {
    return this.service.materialsSearch(query);
  }

  @Get(':projectId/sources')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  sources(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): ReturnType<ProjectBoqService['sources']> {
    return this.service.sources(projectId);
  }

  @Get(':projectId/documents')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): ReturnType<ProjectBoqService['list']> {
    return this.service.list(projectId);
  }

  @Get(':projectId')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  get(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): ReturnType<ProjectBoqService['get']> {
    return this.service.get(projectId);
  }

  @Get(':projectId/revisions/:revision')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  revision(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('revision', ParseIntPipe) revision: number,
  ): ReturnType<ProjectBoqService['revision']> {
    return this.service.revision(projectId, revision);
  }

  @Get(':projectId/preview')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  preview(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: PreviewProjectBoqDto,
  ): ReturnType<ProjectBoqService['preview']> {
    return this.service.preview(projectId, query.quotationId);
  }

  @Post(':projectId/generate')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  generate(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: GenerateProjectBoqDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<ProjectBoqService['generate']> {
    return this.service.generate(projectId, input, user.id);
  }

  @Patch(':projectId/lines/:lineId')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  updateLine(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body() input: UpdateProjectBoqLineDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<ProjectBoqService['updateLine']> {
    return this.service.updateLine(projectId, lineId, input, user.id);
  }

  @Post(':projectId/lines')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  addLine(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: AddProjectBoqLineDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<ProjectBoqService['addLine']> {
    return this.service.addLine(projectId, input, user.id);
  }

  @Put(':projectId/lines')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  replaceLines(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: ReplaceProjectBoqLinesDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<ProjectBoqService['replaceLines']> {
    return this.service.replaceLines(projectId, input, user.id);
  }

  @Post(':projectId/jenny-draft')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  jennyDraft(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): ReturnType<ProjectBoqJennyService['draft']> {
    return this.jenny.draft(projectId);
  }

  @Post(':projectId/export')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE, PERMISSIONS.DRIVE_UPLOAD)
  exportToDrive(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: ExportProjectBoqDto,
  ): ReturnType<ProjectBoqExportService['exportToDrive']> {
    return this.exports.exportToDrive(projectId, input.revision);
  }

  @Post(':projectId')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<ProjectBoqService['create']> {
    return this.service.create(projectId, user.id);
  }

  @Delete(':projectId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  remove(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<ProjectBoqService['remove']> {
    return this.service.remove(projectId, user.id);
  }
}
