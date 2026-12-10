import {
  Get,
  Put,
  Body,
  Param,
  Controller,
  ParseUUIDPipe,
  StreamableFile,
} from '@nestjs/common';

import {
  type IExecutionDueRead,
  ProjectExecutionDueService,
} from './project-execution-due.service';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { SaveExecutionTeamDto } from './dto/save-execution-team.dto';
import { ProjectExecutionService } from './project-execution.service';
import { SaveExecutionNotesDto } from './dto/save-execution-notes.dto';
import type { IProjectExecution } from './project-execution.interface';
import { SaveExecutionTermsDto } from './dto/save-execution-terms.dto';
import { SaveExecutionMarksDto } from './dto/save-execution-marks.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ProjectExecutionExportService } from './project-execution-export.service';

@ApiTags('project-execution')
@ApiBearerAuth()
@Controller('project/:id/execution')
export class ProjectExecutionController {
  constructor(
    private readonly service: ProjectExecutionService,
    private readonly exporter: ProjectExecutionExportService,
    private readonly dueService: ProjectExecutionDueService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    return this.service.get(id, user);
  }

  @Get('due')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  due(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IExecutionDueRead> {
    return this.dueService.get(id, user);
  }

  @Get('export')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  async export(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<StreamableFile> {
    const { buffer, filename } = await this.exporter.export(id, user);

    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
  }

  @Put('marks')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  setMarks(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SaveExecutionMarksDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    return this.service.setMarks(id, input, user);
  }

  @Put('notes')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  setNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SaveExecutionNotesDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    return this.service.setNotes(id, input, user);
  }

  @Put('team')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  setTeam(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SaveExecutionTeamDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    return this.service.setTeam(id, input, user);
  }

  @Put('terms')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  setTerms(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SaveExecutionTermsDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    return this.service.setTerms(id, input, user);
  }
}
