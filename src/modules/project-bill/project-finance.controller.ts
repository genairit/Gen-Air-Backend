import {
  Get,
  Body,
  Param,
  Patch,
  HttpCode,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import type {
  IFinanceMonth,
  IProjectFinanceRow,
} from './interfaces/project-finance.interface';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectFinanceService } from './project-finance.service';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { UpdateProjectCollectionDto } from './dto/update-project-collection.dto';

@ApiTags('finance')
@ApiBearerAuth()
@Controller('finance')
export class ProjectFinanceController {
  constructor(private readonly service: ProjectFinanceService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD, PERMISSIONS.PROJECTS_READ)
  list(): Promise<IProjectFinanceRow[]> {
    return this.service.list();
  }

  @Get('monthly')
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD, PERMISSIONS.PROJECTS_READ)
  monthly(): Promise<IFinanceMonth[]> {
    return this.service.monthly();
  }

  @Patch(':projectId/collection')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD, PERMISSIONS.PROJECTS_READ)
  updateCollection(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: UpdateProjectCollectionDto,
  ): Promise<void> {
    return this.service.updateCollection(projectId, dto);
  }
}
