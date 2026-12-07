import {
  Get,
  Put,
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
import { PERMISSIONS } from '@Constants/authorization.constant';
import { SetAgreedPricesDto } from './dto/set-agreed-prices.dto';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ProjectDeveloperOrderService } from './project-developer-order.service';
import { ProjectDeveloperOrder } from './entities/project-developer-order.entity';
import { CreateProjectDeveloperOrderDto } from './dto/project-developer-order.dto';
import { UpdateProjectDeveloperOrderDto } from './dto/update-project-developer-order.dto';
import type { IProjectDeveloperOrdersRead } from './interfaces/project-developer-order.interface';

@ApiTags('project-developer-order')
@ApiBearerAuth()
@Controller('project/:projectId/developer-orders')
export class ProjectDeveloperOrderController {
  constructor(private readonly service: ProjectDeveloperOrderService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IProjectDeveloperOrdersRead> {
    return this.service.list(projectId);
  }

  @Put('agreed-prices')
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  setAgreedPrices(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: SetAgreedPricesDto,
  ): Promise<IProjectDeveloperOrdersRead> {
    return this.service.setAgreedPrices(projectId, input);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: CreateProjectDeveloperOrderDto,
  ): Promise<ProjectDeveloperOrder> {
    return this.service.create(projectId, input);
  }

  @Patch(':orderId')
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  update(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() changes: UpdateProjectDeveloperOrderDto,
  ): Promise<ProjectDeveloperOrder> {
    return this.service.update(projectId, orderId, changes);
  }

  @Delete(':orderId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  delete(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<void> {
    return this.service.delete(projectId, orderId);
  }
}
