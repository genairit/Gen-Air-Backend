import {
  Get,
  Put,
  Body,
  Param,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { SaveExecutionTeamDto } from './dto/save-execution-team.dto';
import { ProjectExecutionService } from './project-execution.service';
import type { IProjectExecution } from './project-execution.interface';
import { SaveExecutionTermsDto } from './dto/save-execution-terms.dto';
import { SaveExecutionMarksDto } from './dto/save-execution-marks.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('project-execution')
@ApiBearerAuth()
@Controller('project/:id/execution')
export class ProjectExecutionController {
  constructor(private readonly service: ProjectExecutionService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    return this.service.get(id, user);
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
