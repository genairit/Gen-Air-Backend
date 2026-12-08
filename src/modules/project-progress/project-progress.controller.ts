import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectProgressService } from './project-progress.service';
import type { IProjectProgress } from './project-progress.interface';
import { Get, Param, Controller, ParseUUIDPipe } from '@nestjs/common';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('project-progress')
@ApiBearerAuth()
@Controller('project/:id/progress')
export class ProjectProgressController {
  constructor(private readonly service: ProjectProgressService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ, PERMISSIONS.TASKS_READ)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<IProjectProgress> {
    return this.service.get(id);
  }
}
