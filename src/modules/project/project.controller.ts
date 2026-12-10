import {
  Get,
  Body,
  Post,
  Param,
  Patch,
  Query,
  Delete,
  HttpCode,
  HttpStatus,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  TProjectRead,
  TApartmentReadPage,
  IProjectStageCounts,
} from './interfaces/project.interface';

import { ProjectService } from './project.service';
import { MoveProjectDto } from './dto/move-project.dto';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { hasPermission } from '@Utilities/permission.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { ICursorPage } from '@Interfaces/cursor-page.interface';
import { ApartmentSearchDto } from './dto/apartment-search.dto';
import { GetProjectsByFilterDto } from './dto/get-by-filter.dto';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { GetProjectCountsByFilterDto } from './dto/get-counts-by-filter.dto';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { GetApartmentsByFilterDto } from './dto/get-apartments-by-filter.dto';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ProjectNameAvailabilityDto } from './dto/project-name-availability.dto';
import type { IApartmentSearchHit } from './interfaces/apartment-search-hit.interface';

@ApiTags('project')
@ApiBearerAuth()
@Controller('project')
export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getByFilter(
    @Query() filter: GetProjectsByFilterDto,
  ): Promise<ICursorPage<TProjectRead>> {
    return this.projectService.getByFilter(filter);
  }

  @Get('stage-counts')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getStageCounts(
    @Query() filter: GetProjectCountsByFilterDto,
  ): Promise<IProjectStageCounts> {
    return this.projectService.getStageCounts(filter);
  }

  @Get('apartment-search')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  searchApartments(
    @Query() query: ApartmentSearchDto,
  ): Promise<IApartmentSearchHit[]> {
    return this.projectService.searchApartments(query.search);
  }

  @Get('name-availability')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  async nameAvailability(
    @Query() query: ProjectNameAvailabilityDto,
  ): Promise<{ available: boolean }> {
    return {
      available: await this.projectService.isNameAvailable(
        query.name,
        query.excludeId ?? null,
      ),
    };
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getById(@Param('id', ParseUUIDPipe) id: string): Promise<TProjectRead> {
    return this.projectService.getById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PROJECTS_CREATE)
  create(
    @Body() project: CreateProjectDto,
    @AuthenticatedUser() creator: IUser,
  ): Promise<TProjectRead> {
    return this.projectService.create(project, creator);
  }

  @Get(':id/apartments/stage-counts')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getApartmentStageCounts(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<IProjectStageCounts> {
    return this.projectService.getApartmentStageCounts(id);
  }

  @Get(':id/apartments')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getApartments(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() filter: GetApartmentsByFilterDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<TApartmentReadPage> {
    return this.projectService.getApartments(
      id,
      filter,
      hasPermission(actor, PERMISSIONS.DRIVE_READ),
    );
  }

  @Post(':id/apartments')
  @RequirePermissions(PERMISSIONS.APARTMENTS_CREATE)
  createApartment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() apartment: CreateApartmentDto,
    @AuthenticatedUser() creator: IUser,
  ): Promise<TProjectRead> {
    return this.projectService.createApartment(id, apartment, creator);
  }

  @Patch(':id/stage')
  @RequirePermissions(PERMISSIONS.PROJECTS_STATUS_CHANGE)
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() move: MoveProjectDto,
    @AuthenticatedUser() user: IUser,
  ): Promise<TProjectRead> {
    return this.projectService.move(id, move, user);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() changes: UpdateProjectDto,
    @AuthenticatedUser() editor: IAuthorizedUser,
  ): Promise<TProjectRead> {
    return this.projectService.updateForActor(id, changes, editor);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.projectService.setArchived(id, true);
  }

  @Post(':id/unarchive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  unarchive(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.projectService.setArchived(id, false);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.PROJECTS_DELETE)
  delete(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.projectService.delete(id);
  }
}
