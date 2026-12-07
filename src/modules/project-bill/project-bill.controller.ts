import {
  Get,
  Body,
  Post,
  Param,
  Patch,
  Delete,
  HttpCode,
  HttpStatus,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ProjectBillService } from './project-bill.service';
import { ProjectBill } from './entities/project-bill.entity';
import { CreateProjectBillDto } from './dto/project-bill.dto';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { UpdateProjectBillDto } from './dto/update-project-bill.dto';
import type { IProjectBillingRead } from './interfaces/project-bill.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('project-bill')
@ApiBearerAuth()
@Controller('project/:projectId/bills')
export class ProjectBillController {
  constructor(private readonly service: ProjectBillService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  getBilling(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IProjectBillingRead> {
    return this.service.getBilling(projectId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: CreateProjectBillDto,
  ): Promise<ProjectBill> {
    return this.service.create(projectId, input);
  }

  @Patch(':billId')
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  update(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('billId', ParseUUIDPipe) billId: string,
    @Body() changes: UpdateProjectBillDto,
  ): Promise<ProjectBill> {
    return this.service.update(projectId, billId, changes);
  }

  @Delete(':billId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  delete(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('billId', ParseUUIDPipe) billId: string,
  ): Promise<void> {
    return this.service.delete(projectId, billId);
  }
}
